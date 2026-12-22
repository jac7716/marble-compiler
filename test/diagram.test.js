import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDiagram, optimize, walk, rng } from '../src/diagram.js';
import { separate, dimensions, layout } from '../src/layout.js';

const random = rng(42);
const randomTable = (n, labels) => Array.from({ length: 2 ** n }, () => Math.floor(random() * labels));

test('every diagram computes its table, for random tables, orders and flips', () => {
  for (let i = 0; i < 400; i++) {
    const n = 1 + (i % 7), table = randomTable(n, 1 + (i % 4));
    const order = Array.from({ length: n }, (_, k) => k).sort(() => random() - 0.5);
    const d = buildDiagram(table, order, order.map(() => random() < 0.5));
    table.forEach((want, row) => assert.equal(walk(d, row), want));
  }
});

test('the optimizer is never worse than the order as written, and stays correct', () => {
  for (let i = 0; i < 40; i++) {
    const n = 2 + (i % 5), table = randomTable(n, 3), { best, naive } = optimize(table, n);
    assert.ok(best.cost <= naive.cost);
    table.forEach((want, row) => assert.equal(walk(best, row), want));
  }
});

test('an adder needs one lane per possible sum', () => {
  for (const n of [1, 2, 3, 4]) {
    // However the bits happen to be numbered.
    for (const scramble of [(v) => v, (v) => 2 * n - 1 - v, (v) => (v * 2) % (2 * n) + (v >= n ? 1 : 0)]) {
      const table = Array.from({ length: 4 ** n }, (_, row) => {
        let sum = 0;
        for (let v = 0; v < 2 * n; v++) if ((row >> scramble(v)) & 1) sum += 2 ** (v % n);
        return sum;
      });
      assert.equal(optimize(table, 2 * n).best.width, 2 ** (n + 1) - 1, `${n} bits`);
    }
  }
});

test('separate keeps the gaps and leaves good positions alone', () => {
  assert.deepEqual(separate([0, 10, 20], [5, 5]), [0, 10, 20]);
  assert.deepEqual(separate([5, 5], [10]), [0, 10]);
  for (let i = 0; i < 200; i++) {
    const want = Array.from({ length: 6 }, () => random() * 50), gaps = Array.from({ length: 5 }, () => random() * 20);
    const got = separate(want, gaps);
    gaps.forEach((g, k) => assert.ok(got[k + 1] - got[k] >= g - 1e-9));
  }
});

test('random programs can all be routed', () => {
  for (let i = 0; i < 60; i++) {
    const n = 1 + (i % 5), plan = layout(optimize(randomTable(n, 3), n).best, dimensions([10, 16, 25][i % 3]));
    assert.ok(Number.isFinite(plan.height) && plan.tracks.length > 0);
  }
});
