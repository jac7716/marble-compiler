import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/lang.js';
import { analyze, answer } from '../src/symbolic.js';
import { plans, route, coveringInputs, assignLayers, rng } from '../src/diagram.js';
import { separate, dimensions, layout } from '../src/layout.js';
import { EXAMPLES } from '../examples/examples.js';

const random = rng(42);
/** A program that looks its answer up in a random table. */
const lookup = (n, kinds) => `input x: ${n}\nlet t = [${Array.from({ length: 2 ** n }, () => Math.floor(random() * kinds)).join(', ')}]\noutput t[x]`;

const check = (source) => {
  const a = analyze(parse(source)), n = a.variables.length, found = plans(a);
  for (const d of Object.values(found)) {
    for (let i = 0; i < Math.min(2 ** n, 2000); i++) {
      const row = n <= 11 ? i : Math.floor(random() * 2 ** n), bits = a.variables.map((_, v) => (row >> v) & 1);
      const path = route(d, bits);
      assert.equal(a.dd.value[d.levels.at(-1)[path.at(-1)].fn], answer(a, bits));
    }
  }
  return found;
};

test('flat and deep machines both compute their program', () => {
  for (const { source } of EXAMPLES) check(source);
  for (let i = 0; i < 40; i++) check(lookup(1 + (i % 5), 2 + (i % 3)));
});

test('an adder needs one lane per possible sum', () => {
  for (const n of [1, 2, 3, 4]) {
    const { flat, deep } = check(`input a: ${n}\ninput b: ${n}\noutput a + b`);
    assert.equal(flat.width, 2 ** (n + 1) - 1);
    assert.ok(deep.width <= flat.width);
  }
});

test('tracks on one layer never cross, and no layer is wasted', () => {
  assert.deepEqual(assignLayers([0, 1, 1, 2]), { layers: [0, 0, 0, 0], count: 1 });
  assert.deepEqual(assignLayers([2, 1, 0]).count, 3);
  for (let i = 0; i < 300; i++) {
    const targets = Array.from({ length: 12 }, () => Math.floor(random() * 8)), { layers } = assignLayers(targets);
    for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) if (layers[a] === layers[b]) assert.ok(targets[a] <= targets[b]);
  }
});

test('covering inputs use every track', () => {
  for (const { source } of EXAMPLES) {
    for (const d of Object.values(plans(analyze(parse(source))))) {
      const used = new Set();
      for (const bits of coveringInputs(d)) route(d, bits).forEach((i, k) => { if (k < d.order.length) used.add(`${k},${i},${Boolean(bits[d.order[k]]) !== d.flips[k]}`); });
      assert.equal(used.size, 2 * d.levels.slice(0, -1).flat().length);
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
  for (let i = 0; i < 30; i++) {
    for (const d of Object.values(plans(analyze(parse(lookup(1 + (i % 5), 3)))))) {
      const plan = layout(d, dimensions([10, 16, 25][i % 3]));
      assert.ok(Number.isFinite(plan.height) && plan.tracks.length > 0);
    }
  }
});
