import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/lang.js';
import { analyze, answer, inputValue } from '../src/symbolic.js';
import { EXAMPLES } from '../examples/examples.js';
import { REFERENCE } from './support/reference.js';

/** Run a program for one set of input values. */
const run = (source, values = {}) => {
  const a = analyze(parse(source));
  return answer(a, a.variables.map((v) => ((values[v.input] ?? 0) >> v.bit) & 1));
};
const value = (expr, env = {}) => run(`${Object.keys(env).map((n) => `input ${n}: 4`).join('\n') || 'input unused'}\noutput ${expr}`, env);

test('operators follow the documented precedence', () => {
  const cases = { '1 + 2 * 3': 7, '6 & 3 == 2': 1, '1 | 2 ^ 3 & 1': 3, '1 << 2 + 1': 8, '10 - 3 - 2': 5, 'not 0 and 1 or 0': 1, '-7 / 2': -4, '-7 % 3': 2, '0x1f + 0b11': 34 };
  for (const [expr, want] of Object.entries(cases)) assert.equal(value(expr), String(want), expr);
});

test('names, bits, functions, lists and if work', () => {
  assert.equal(value('n[2]', { n: 4 }), '1');
  assert.equal(value('max(n, 9) + min(1, 2) + abs(-3)', { n: 5 }), '13');
  assert.equal(value('if n > 3 then "HI" else "LO"', { n: 5 }), 'HI');
  assert.equal(value('[5, 6, 7, 8][n % 4]', { n: 6 }), '7');
  assert.equal(value('(n * n)[3]', { n: 3 }), '1');
});

test('variables, loops, blocks and functions work', () => {
  assert.equal(run('input n: 3\nfn twice(x) = x * 2\nfn sum(k) {\n  var t = 0\n  for i in 1 to k { t += i }\n  return t\n}\noutput twice(n) + sum(4)', { n: 5 }), '20');
  assert.equal(run('input n: 3\nvar t = [0, 0, 0]\nt[n % 3] = 9\nt[0] += 1\noutput t[0] * 100 + t[1] * 10 + t[2]', { n: 4 }), '190');
  const steps = 'input n: 2\nvar s = 0\nif n == 0 { s = 1 } else if n == 1 {\n  s = 2\n}\nelse { s = 3 }\noutput s';
  assert.deepEqual([0, 1, 2, 3].map((n) => run(steps, { n })), ['1', '2', '3', '3']);
});

test('a mistake only counts if an input can reach it', () => {
  assert.equal(run('input n: 2\noutput if n == 0 then 0 else 6 / n', { n: 2 }), '3');
  assert.equal(run('input n: 2\nvar r = 0\nif n != 0 { r = 6 / n }\noutput r', { n: 3 }), '2');
  assert.throws(() => run('input n: 2\noutput 6 / n'), /line 2, column 10: division by zero when n=0/);
  assert.throws(() => run('input n: 2\noutput [1, 2, 3][n]'), /fall outside a list of 3 when n=3/);
});

test('mistakes are reported with their position', () => {
  const fails = (source, pattern) => assert.throws(() => run(source), pattern, source);
  fails('input a\noutput b', /line 2, column 8: "b" is not defined/);
  fails('input a\noutput a +', /line 2, column 11: expected a value/);
  fails('input a, a\noutput a', /already defined/);
  fails('input a\noutput a $ 1', /unexpected character "\$"/);
  fails('input a\noutput "X" + 1', /expected a number, found "X"/);
  fails('input a: 20\ninput b: 8\noutput a', /28 input bits; the limit is 24/);
  fails('input a', /needs an output/);
  fails('', /needs at least one input/);
  fails('input a\noutput constructor(a)', /unknown function/);
  fails('input a\nlet x = 1\nx = 2\noutput x', /line 3, column 1: "x" cannot be changed/);
  fails('input a\nx = 2\noutput a', /start with "var x/);
  fails('input a\nfor i in 0 to 3 {\noutput a', /expected a statement|never closed/);
  fails('input a\nfor i in 0 to a { }\noutput a', /end of a loop cannot depend on the inputs/);
  fails('input a\nfor i in 0 to 999999 { }\noutput a', /too many steps/);
  fails('input a\nfn f(x) = f(x)\noutput f(a)', /unknown function "f"/);
  fails('input a\nfn f(x, y) = x\noutput f(a)', /takes 2 values, not 1/);
  fails('input a: 12\ninput b: 12\noutput a * b', /too many different values at once/);
});

test('names that exist on Object.prototype are ordinary names', () => {
  assert.equal(run('input constructor, toString\noutput constructor + toString', { constructor: 1, toString: 1 }), '2');
});

for (const { id, source } of EXAMPLES) {
  test(`${id} gives the right answer for every input`, () => {
    const program = parse(source), a = analyze(program), n = a.variables.length;
    for (let row = 0; row < 2 ** n; row++) {
      const bits = a.variables.map((_, v) => (row >> v) & 1);
      const input = Object.fromEntries(program.inputs.map((i) => [i.name, inputValue(a.variables, i.name, bits)]));
      assert.equal(answer(a, bits), String(REFERENCE[id](input)), JSON.stringify(input));
    }
  });
}
