import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/lang.js';
import { analyze, answer } from '../src/symbolic.js';
import { design } from '../src/compile.js';
import { route, landing, coveringInputs, mergeOrders, mergedLength, rng } from '../src/diagram.js';
import { nearest, dimensions, layout, polylineDistance, closer } from '../src/layout.js';
import { EXAMPLES } from '../examples/examples.js';

const random = rng(42);
/** A program that looks its answer up in a random table. */
const lookup = (n, kinds) => `input x: ${n}\nlet t = [${Array.from({ length: 2 ** n }, () => Math.floor(random() * kinds)).join(', ')}]\noutput t[x]`;
// Machines with several marbles are tested in marbles.test.js.
const one = EXAMPLES.filter((e) => !['Several marbles', 'Showcase (very large)'].includes(e.group) && !['secret', 'chain'].includes(e.id));
const programs = [...one.map((e) => e.source), ...Array.from({ length: 25 }, (_, i) => lookup(1 + (i % 5), 2 + (i % 3)))]
  .map((source) => { const analysis = analyze(parse(source)); return { source, analysis, diagram: design(source, {}, analysis) }; });

test('every machine computes its program', () => {
  for (const { analysis, diagram } of programs) {
    const n = analysis.variables.length;
    for (let i = 0; i < Math.min(2 ** n, 4096); i++) {
      const row = n <= 12 ? i : Math.floor(random() * 2 ** n), bits = analysis.variables.map((_, v) => Math.floor(row / 2 ** v) % 2);
      assert.equal(landing(diagram, bits), answer(analysis, bits));
    }
  }
});

test('marbles are sent forward, backward, left and right in every example', () => {
  for (const { analysis, diagram } of programs.slice(0, one.length)) {
    const seen = new Set();
    for (const bits of coveringInputs(diagram)) for (const s of route(diagram, bits)) seen.add(`layer ${s.layer}`).add(`side ${s.side}`);
    for (const way of ['layer 0', 'layer 1', 'side -1', 'side 1']) assert.ok(seen.has(way), `${way} is never used`);
    assert.equal(new Set(diagram.order).size, analysis.variables.length);
  }
});

test('flaps on one rod all turn the same way, and some examples use them', () => {
  const rods = programs.flatMap(({ diagram }) => diagram.stations.filter((s) => s.rod));
  assert.ok(rods.length > 3);
  for (const { nodes } of rods) assert.equal(new Set(nodes.map((n) => n.cells.join()).filter((c) => c === '0,1' || c === '1,0')).size, 1);
});

test('answers go on more layers when there are many, and only then', () => {
  const layers = (source) => { const { fan, width } = design(source, { memory: false }); return [fan ? 2 << fan.stages.length : 1, width]; };
  assert.equal(layers('input a: 3\noutput if a > 4 then "YES" else "NO"')[0], 1);
  const [few, narrow] = layers('input a: 3\ninput b: 3\noutput a + b');
  assert.ok(few > 1 && narrow < 15, 'the 15 sums no longer need 15 columns');
  assert.equal(layers('input a: 8\noutput a * a')[0], 8);
});

test('covering inputs reach every bin', () => {
  for (const { diagram } of programs.filter((p) => p.diagram.fan)) {
    const seen = new Set(coveringInputs(diagram).map((bits) => { const { to, layer } = route(diagram, bits).at(-1); return [to, layer, ...diagram.fan.stages.map((s) => bits[s.variable])].join(); }));
    assert.equal(seen.size, diagram.fan.lanes.flat().length * 2 ** diagram.fan.stages.length);
  }
});

test('merged orders contain both orders and are as short as possible', () => {
  const contains = (all, part) => { let i = 0; for (const x of all) if (x === part[i]) i++; return i === part.length; };
  const shortest = (a, b) => (!a.length ? b.length : !b.length ? a.length : a[0] === b[0] ? 1 + shortest(a.slice(1), b.slice(1)) : 1 + Math.min(shortest(a.slice(1), b), shortest(a, b.slice(1))));
  for (let i = 0; i < 300; i++) {
    const [a, b] = [0, 1].map(() => Array.from({ length: Math.floor(random() * 7) }, () => Math.floor(random() * 4))), all = mergeOrders(a, b);
    assert.ok(contains(all, a) && contains(all, b));
    assert.equal(all.length, shortest(a, b));
    assert.equal(mergedLength(a, b), all.length);
  }
});

test('covering inputs use every track', () => {
  for (const { diagram } of programs) {
    const used = new Set();
    for (const bits of coveringInputs(diagram)) route(diagram, bits).forEach((s, k) => used.add(`${k},${s.from},${s.layer},${s.side}`));
    assert.equal(used.size, diagram.stations.flatMap((s) => s.nodes.flatMap((n) => n.exit.flatMap((e) => e ?? []))).length);
  }
});

test('nearest positions keep the rules and are the best possible', () => {
  for (let i = 0; i < 60; i++) {
    const pulls = Array.from({ length: 3 }, () => [Math.floor(random() * 8), Math.floor(random() * 8)]), rules = [0, 1].map(() => ({ near: random() < 0.5, far: 3 + Math.floor(random() * 3) }));
    const fits = (x) => rules.every((r, k) => { const g = x[k + 1] - x[k]; return g >= r.far || (r.near && g === 2); });
    const cost = (x) => x.reduce((s, v, k) => s + pulls[k].reduce((t, p) => t + (v - p) ** 2, 0) / 2 + 1e-4 * v * v, 0);
    const got = nearest(pulls, rules);
    assert.ok(fits(got));
    let best = Infinity;
    for (let a = -9; a < 16; a++) for (let b = a; b < 20; b++) for (let c = b; c < 26; c++) if (fits([a, b, c])) best = Math.min(best, cost([a, b, c]));
    assert.ok(cost(got) <= best + 1e-9);
  }
});

test('the quick distance check agrees with the exact one', () => {
  const point = () => [random() * 60, random() * 60];
  for (let i = 0; i < 2000; i++) {
    const [p, q] = [0, 1].map(() => Array.from({ length: 2 + (i % 3) }, point)), limit = 1 + random() * 30;
    assert.equal(closer(p, q, limit), polylineDistance(p, q) < limit);
  }
});

test('tracks that lead to different places keep a wall between them', () => {
  for (const [i, { diagram }] of programs.entries()) {
    const dim = dimensions([10, 16, 25][i % 3]), { plans: [{ tracks, height }] } = layout(diagram, dim, dim.track + dim.wall + 0.6);
    assert.ok(Number.isFinite(height));
    tracks.forEach((a, p) => {
      for (const b of tracks.slice(p + 1)) {
        if (a.level !== b.level || a.layer !== b.layer || a.to === b.to) continue;
        // The two exits of one switch start together, so skip their fork.
        const [x, y] = a.from === b.from ? [a.points.slice(2), b.points.slice(2)] : [a.points, b.points];
        assert.ok(polylineDistance(x, y) >= dim.track + dim.wall - 0.05, `level ${a.level}`);
      }
    });
  }
});
