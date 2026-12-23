// Machines with memory, without any physics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/lang.js';
import { analyze, answer } from '../src/symbolic.js';
import { design } from '../src/compile.js';
import { recall } from '../src/memory.js';
import { landing, written, coveringInputs, rng, FRONT } from '../src/diagram.js';
import { EXAMPLES } from '../examples/examples.js';

const PROGRAMS = {
  add: 'input a: 8, b: 8\noutput a + b', subtract: 'input a: 8, b: 8\noutput a - b', long: 'input a: 80, b: 80\noutput a + b',
  divide: 'input a: 30\noutput a / 3', both: 'input a: 14\noutput q = a / 3, r = a % 3', xor: 'input a: 16, b: 16\noutput a ^ b',
  words: 'input a: 14\noutput third = a / 3, even = if a % 3 == 0 then "YES" else "NO"', times: 'input a: 12\noutput a * 5', negative: 'input a: 8, b: 8\noutput -1 - a - b',
};
for (const [name, source] of Object.entries(PROGRAMS)) test(`${name}: the rods and the bin give the right answer`, () => {
  const analysis = analyze(parse(source)), diagram = design(source, { memory: true }, analysis), random = rng(5);
  assert.ok(diagram.memory);
  const inputs = [...coveringInputs(diagram), ...Array.from({ length: 1500 }, () => analysis.variables.map(() => +(random() < 0.5)))];
  for (const bits of inputs) {
    const wrote = written(diagram, bits), values = diagram.memory.digits.map((_, i) => wrote.find((w) => w.bit === i).value);
    assert.equal(wrote.length, values.length);
    assert.equal(recall(diagram.memory, values, landing(diagram, bits), analysis), answer(analysis, bits));
  }
  for (const s of diagram.stations) if (s.write !== null) assert.ok(s.nodes.length <= 10 && s.nodes.every((n) => n.cells.every((c) => c === FRONT || c === 1)));
});

test('too many answers to join do not stop the search for a machine', () => {
  const few = design('input cards[12]: 2\nvar count = [0] * 4\nfor c in cards { count[c] += 1 }\noutput a = count[0], b = count[1], c = count[2], d = count[3]');
  assert.equal(few.marbles.length, 4);
});

test('memory is only used where it makes a real difference', () => {
  for (const id of ['adder', 'multiply', 'gcd', 'median', 'cpu', 'times']) assert.equal(design(EXAMPLES.find((e) => e.id === id).source, { memory: true }).memory, undefined, id);
  const source = 'input a: 16, b: 16\noutput a + b';
  const without = design(source, { memory: false });
  assert.equal(without.memory, undefined);
  assert.ok(design(source).size * 10 < without.size);
});
