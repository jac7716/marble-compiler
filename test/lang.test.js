import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, truthTable, evaluate } from '../src/lang.js';

const value = (expr, env = {}) => {
  const inputs = Object.keys(env).map((n) => `input ${n}: 4`).join('\n') || 'input unused';
  return evaluate(parse(`${inputs}\noutput ${expr}`).outputs[0].value, env);
};

test('operators follow the documented precedence', () => {
  assert.equal(value('1 + 2 * 3'), 7);
  assert.equal(value('6 & 3 == 2'), 1);
  assert.equal(value('1 | 2 ^ 3 & 1'), 3);
  assert.equal(value('1 << 2 + 1'), 8);
  assert.equal(value('10 - 3 - 2'), 5);
  assert.equal(value('not 0 and 1 or 0'), 1);
  assert.equal(value('-7 / 2'), -4);
  assert.equal(value('-7 % 3'), 2);
});

test('names, bits, functions, strings and if work', () => {
  assert.equal(value('n[2]', { n: 4 }), 1);
  assert.equal(value('max(n, 9) + min(1, 2) + abs(-3)', { n: 5 }), 13);
  assert.equal(value('if n > 3 then "HI" else "LO"', { n: 5 }), 'HI');
  assert.equal(value('if n > 3 then 1\n  else if n > 1 then 2\n  else 3', { n: 2 }), 2);
});

test('mistakes are reported with their position', () => {
  const fails = (source, pattern) => assert.throws(() => truthTable(parse(source)), pattern);
  fails('input a\noutput b', /line 2, column 8: "b" is not defined/);
  fails('input a\noutput a +', /line 2, column 11: expected a value/);
  fails('input a, a\noutput a', /already defined/);
  fails('input a\noutput 1 / a', /division by zero when a=0/);
  fails('input a\noutput a $ 1', /unexpected character "\$"/);
  fails('input a\noutput "X" + 1', /expected a number, found "X"/);
  fails('input a: 8\ninput b: 8\noutput a', /16 input bits; the limit is 10/);
  fails('input a', /needs an output/);
  fails('', /needs at least one input/);
  fails('input a\noutput constructor(a)', /unknown function/);
});

test('names that exist on Object.prototype are ordinary names', () => {
  const { table, labels } = truthTable(parse('input constructor, toString\noutput constructor + toString'));
  assert.deepEqual(table.map((t) => labels[t]), ['0', '1', '1', '2']);
});
