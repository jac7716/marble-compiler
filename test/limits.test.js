import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, bitOf } from '../src/lang.js';
import { analyze, answer, inputValue } from '../src/symbolic.js';
import { splits, read, untag } from '../src/marbles.js';
import { rng } from '../src/diagram.js';

const random = rng(9), long = (bits) => Array.from({ length: bits }, () => +(random() < 0.5)).reduce((n, b) => n * 2n + BigInt(b), 0n);
const cases = {
  'a + b': [100, (a, b) => a + b], 'a - b': [100, (a, b) => a - b], 'max(a, b) - min(a, b)': [64, (a, b) => (a > b ? a - b : b - a)],
  '(a ^ b) << 3': [100, (a, b) => (a ^ b) << 3n], 'if a > b then a else b + 1': [100, (a, b) => (a > b ? a : b + 1n)], '(a + b) >> 40': [70, (a, b) => (a + b) >> 40n], 'a == b': [400, (a, b) => BigInt(a === b)],
};
for (const [expr, [bits, js]] of Object.entries(cases)) {
  test(`${expr} with ${bits} bits each matches BigInt`, () => {
    const analysis = analyze(parse(`input a: ${bits}, b: ${bits}\noutput ${expr}`));
    for (let i = 0; i < 40; i++) {
      const a = i === 0 ? 2n ** BigInt(bits) - 1n : long(bits), b = i < 3 ? a : long(bits), set = analysis.variables.map((v) => bitOf(v.input === 'a' ? a : b, v.bit));
      assert.equal(BigInt(inputValue(analysis.variables, 'a', set)), a);
      assert.equal(answer(analysis, set), String(js(a, b)));
    }
  });
}

test('marbles spell out numbers that are too long for a double', () => {
  const analysis = analyze(parse('input a: 80, b: 80\noutput a + b')), way = splits(analysis).find((w) => w.key === 'base 2'), { dd, roots } = way.build();
  assert.equal(way.marbles.length, 81);
  for (let i = 0; i < 20; i++) {
    const set = analysis.variables.map(() => +(random() < 0.5));
    const labels = roots.map((id) => { while (!dd.isConstant(id)) id = set[analysis.order[dd.level[id]]] ? dd.high[id] : dd.low[id]; return untag(dd.value[id]).label; });
    assert.equal(read(way.marbles, labels, analysis), answer(analysis, set));
  }
});

test('what still does not work says so', () => {
  assert.throws(() => parse('input a: 1001\noutput a'), /1 to 1000 bits/);
  assert.throws(() => parse('input a: 4\noutput a + 99999999999999999999'), /numbers in the program go up to/);
  assert.throws(() => analyze(parse('input a: 80, b: 80\noutput (a + b) / (b + 1)')), /over 53 bits|too many different values/);
});
