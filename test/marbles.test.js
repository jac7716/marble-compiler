// Machines with several marbles, before any physics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/lang.js';
import { analyze, answer } from '../src/symbolic.js';
import { design } from '../src/compile.js';
import { spread, rng } from '../src/diagram.js';
import { read, untag, shares, splits, partials, mark, explain, formulas } from '../src/marbles.js';
import { EXAMPLES } from '../examples/examples.js';

test('every way to share the work gives the right answer', () => {
  for (const source of ['input a: 3, b: 3\noutput a * b', 'input a: 3, b: 3\noutput a * b - 9', 'input a: 3, b: 3\noutput q = a / (b + 1), r = a % (b + 1)']) {
    const analysis = analyze(parse(source)), { order, variables } = analysis, ways = [...splits(analysis, 3), ...shares(analysis), ...partials(analysis)];
    assert.ok(ways.length > 2);
    for (const way of ways) {
      const { dd, roots } = way.build();
      for (let row = 0; row < 64; row++) {
        const bits = variables.map((_, v) => (row >> v) & 1);
        const labels = roots.map((id) => { while (!dd.isConstant(id)) id = bits[order[dd.level[id]]] ? dd.high[id] : dd.low[id]; return untag(dd.value[id]).label; });
        assert.equal(read(way.marbles, labels, analysis), answer(analysis, bits), way.key);
      }
    }
  }
});

test('each marble is a digit in any base, also below zero', () => {
  const analysis = analyze(parse('input a: 5, b: 4\noutput a * 3 - b * 7')), ways = splits(analysis), bases = new Set();
  for (const way of ways) {
    const { dd, roots } = way.build(), { base } = way.marbles[0];
    bases.add(base);
    // Weights go down by the base, and no marble has more places to land than that.
    way.marbles.forEach((m, i) => assert.equal(m.weight, base ** (way.marbles.length - 1 - i)));
    for (const id of roots) assert.ok([...dd.nodes(id)].filter((x) => dd.isConstant(x)).length <= base, way.key);
    for (let row = 0; row < 512; row++) {
      const bits = analysis.variables.map((_, v) => (row >> v) & 1);
      const labels = roots.map((id) => { while (!dd.isConstant(id)) id = bits[analysis.order[dd.level[id]]] ? dd.high[id] : dd.low[id]; return untag(dd.value[id]).label; });
      assert.equal(read(way.marbles, labels, analysis), answer(analysis, bits), way.key);
    }
  }
  for (const base of [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16]) assert.ok(bases.has(base), `base ${base} is never tried`);
});

test('digits are only for programs with many answers', () => {
  const few = analyze(parse('input a: 5, b: 5\noutput a - b')), many = analyze(parse('input a: 6, b: 5\noutput a - b'));
  assert.deepEqual(splits(few), []);
  assert.ok(splits(many).length > 5);
  const two = splits(analyze(parse('input a: 2, b: 2\noutput p = a + b, q = a * b')));
  assert.deepEqual(two.map((w) => w.key), ['each']);
});

test('the base suits the program', () => {
  const base = (source) => design(source).marbles?.[0].base;
  assert.equal(base(EXAMPLES.find((e) => e.id === 'rounds').source), 3);
  assert.equal(base('input a: 4, b: 4, c: 4\noutput (a % 5) * 25 + (b % 5) * 5 + c % 5'), 5);
  assert.equal(base('input a: 4, b: 4, c: 4\noutput (a % 10) * 100 + (b % 10) * 10 + c % 10'), 10);
});

test('numbers that are too long to list are split into digits', () => {
  for (const source of ['input a: 16, b: 16\noutput a + b', 'input a: 14, b: 14\noutput a - b', 'input a: 24\noutput q = a / 10, r = a % 10']) {
    const analysis = analyze(parse(source)), ways = splits(analysis), random = rng(5);
    assert.equal(analysis.root, null);
    assert.ok(ways.length >= 2);
    for (const way of ways) {
      const { dd, roots } = way.build();
      assert.ok([2, 4, 8, 16, 32, 64].includes(way.marbles.find((m) => m.base).base));
      for (let i = 0; i < 300; i++) {
        const bits = analysis.variables.map(() => +(random() < 0.5));
        const labels = roots.map((id) => { while (!dd.isConstant(id)) id = bits[analysis.order[dd.level[id]]] ? dd.high[id] : dd.low[id]; return untag(dd.value[id]).label; });
        assert.equal(read(way.marbles, labels, analysis), answer(analysis, bits), way.key);
      }
    }
  }
});

test('a text has a marble for each character', () => {
  const analysis = analyze(parse('input w: text[2], swap\noutput if swap then w[1] + w[0] else w, swap')), [way] = splits(analysis);
  assert.equal(way.key, 'each');
  assert.deepEqual(way.marbles.map((m) => m.letter), ['1', '2', 'C']);
  assert.deepEqual(formulas(way.marbles).map((f) => f.sum), ['1 2', 'C']);
  assert.equal(mark(way.marbles[0], 'H'), '1H');
  assert.equal(mark(way.marbles[0], ' '), '1_');
  assert.equal(read(way.marbles, ['H', ' ', '1'], analysis), 'H 1');
});

test('bins say whose they are, and how to read them', () => {
  const [way] = splits(analyze(parse('input a: 8\noutput tens = a / 10, ones = a % 10'))).filter((w) => w.key === 'base 4');
  assert.deepEqual(formulas(way.marbles), [{ title: 'tens', sum: '16 x A + 4 x B + C', base: 4, text: false }, { title: 'ones', sum: 'D', base: null, text: false }]);
  assert.equal(mark(way.marbles[1], '3'), 'B3');
  assert.equal(mark(way.marbles[1], '-3'), 'B -3');
  assert.equal(mark({ letter: null }, '3'), '3');
  assert.deepEqual(explain(way.marbles, ['1', '0', '3', '7']), ['tens: digits in base 4, 1×16 + 0×4 + 3 = 19']);
});

test('a stack of decks is closer to a cube', () => {
  const source = 'input a: 8, b: 8\noutput a + b', flat = design(source, { memory: false }), cube = design(source, { cube: true });
  assert.ok(cube.decks.length > 1);
  assert.ok(flat.marbles.length > 1);
});

test('one marble is used when it does well enough', () => {
  for (const id of ['adder', 'majority', 'maze', 'times']) assert.equal(design(EXAMPLES.find((e) => e.id === id).source).marbles, undefined, id);
});

test('programs that are too big say so, and do not blame the compiler', () => {
  assert.throws(() => design('input a: 12\noutput a * a', { huge: false }), (e) => e.name === 'CompileError' && /has to remember too much at once/.test(e.message));
  assert.throws(() => design('input a: 14, b: 14\noutput a * b'), (e) => e.name === 'CompileError' && /too many different values at once/.test(e.message));
});

test('marbles are spread evenly over decks', () => {
  assert.deepEqual(spread([5, 1, 1, 1, 5], 3), [[0], [1, 2, 3], [4]]);
  assert.deepEqual(spread([1, 1, 1, 1], 2), [[0, 1], [2, 3]]);
  assert.deepEqual(spread([3], 1), [[0]]);
});
