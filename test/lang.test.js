import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/lang.js';
import { analyze, answer, spell } from '../src/symbolic.js';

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

test('while repeats, and inputs can change', () => {
  const steps = 'input n: 4\nvar c = 0\nwhile n > 0 { n /= 2; c++ }\noutput c';
  assert.deepEqual([0, 1, 7, 8].map((n) => run(steps, { n })), ['0', '1', '3', '4']);
  assert.throws(() => run('input n: 2\nwhile n > 1 { }\noutput n'), /still going after 1000 turns when n=2/);
  assert.throws(() => run('input n: 2\nvar x = 0\nwhile 6 / n > 9 { x = 1 }\nwhile x > 9 { x -= 1 }\nwhile 6 / n > 0 { n = 7; x = 2 }\noutput x'), /division by zero when n=0/);
});

test('an output inside a block ends the program', () => {
  const size = 'input n: 3\nif n > 5 { output "BIG" }\nn += 1\nif n == 1 { output "NONE"; }\noutput n';
  assert.deepEqual([0, 3, 6].map((n) => run(size, { n })), ['NONE', '4', 'BIG']);
  const first = 'input n: 4\nfor i in 0 to 3 {\n  if n[i] { output i }\n}\noutput "NONE"';
  assert.deepEqual([0, 4, 6, 8].map((n) => run(first, { n })), ['NONE', '2', '1', '3']);
  assert.equal(run('input n\nif n { output a = 1, b = 2 } else { output 0 }', { n: 1 }), 'a=1 b=2');
  assert.throws(() => run('input n\nif n { output 1 }'), /can end here without an output when n=0/);
  assert.throws(() => run('input n\nif n { output 1\n n = 0 }\noutput 2'), /nothing after this output can run/);
  assert.throws(() => run('input n\nfn f(x) { output 1\n return x }\noutput f(n)'), /with "return", not "output"/);
});

test('small habits from other languages work', () => {
  assert.equal(run("input n: 3;\nvar x = 2; x *= 3; x--;\nif n == 1 { x = 0 } elif n == 2 { x += true } else { x = 9 }\noutput x;", { n: 2 }), '6');
  assert.equal(run("input n\noutput if n then 'YES' else 'NO'", { n: 1 }), 'YES');
});

test('the usual mistakes say what to write instead', () => {
  const says = (source, pattern) => assert.throws(() => run(source), pattern, source);
  says('input n: 2\nif n > 1:\n  output n', /line 2, column 9: put the block in \{/);
  says('input n: 2\nif n = 1 { }\noutput n', /line 2, column 6: use "=="/);
  says('input n = 2\noutput n', /number of bits with ":"/);
  says('input n\nprint(n)', /use "output"/);
  says('input n\nconsole.log(n)', /use "output"/);
  says('input n\nconst x = n\noutput x', /use "let"/);
  says('input n\nfor i in range(4) { }\noutput n', /count with "for i in 0 to 7/);
  says('input n\noutput n // 2', /comments start with "#"/);
  says('input n\noutput "YES', /never closed/);
  says('input n\nelse { }\noutput n', /no "if" before it/);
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
  fails('input a: 900\ninput b: 128\noutput a', /1028 input bits; the limit is 1000/);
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
  fails('input a: 16\ninput b: 16\noutput a * b', /too many different values at once/);
});

test('wide inputs can be compared, and large numbers keep all their bits', () => {
  const wide = (source, values) => { const a = analyze(parse(source)); return answer(a, a.variables.map((v) => Math.floor((values[v.input] ?? 0) / v.weight) % 2)); };
  for (const [op, want] of Object.entries({ '<': [1, 0, 0], '<=': [1, 1, 0], '>': [0, 0, 1], '>=': [0, 1, 1], '==': [0, 1, 0], '!=': [1, 0, 1] })) {
    [[70000, 70001], [81234, 81234], [99999, 34463]].forEach(([a, b], i) => assert.equal(wide(`input a: 18, b: 17\noutput a ${op} b`, { a, b }), String(want[i]), `${a} ${op} ${b}`));
  }
  const big = (expr) => run(`input n\noutput ${expr}`);
  assert.equal(big('(1 << 40) + 3 & 1 << 40'), String(2 ** 40));
  assert.equal(big('(1 << 40 | 5) >> 38'), '4');
  assert.equal(big('(1 << 40 ^ 6) % 100'), String((2 ** 40 + 6) % 100));
  assert.equal(big('-8 >> 1'), '-4');
});

/** Like run, but with lists and texts as inputs. */
function give(source, inputs) {
  const program = parse(source), a = analyze(program), values = { ...inputs };
  for (const g of program.groups) Object.assign(values, g.text ? spell(g, inputs[g.name]) : Object.fromEntries(g.items.map((name, i) => [name, inputs[g.name][i]])));
  return answer(a, a.variables.map((v) => Math.floor((values[v.input] ?? 0) / v.weight) % 2));
}

test('a long number can be changed in an if', () => {
  assert.equal(run('input a: 24\nvar n = a + 1\nif n > 5 { n -= 5 }\noutput n', { a: 16777215 }), '16777211');
});

test('lists as inputs, and what works on them', () => {
  const list = 'input c[4]: 3\n';
  const say = (expr, c) => give(`${list}output ${expr}`, { c });
  assert.equal(say('sum(c), min(c), max(c), len(c)', [3, 7, 0, 5]), '15 0 7 4');
  assert.equal(say('3 in c, 6 in c, 6 not in c, not 3 in c', [3, 7, 0, 5]), '1 0 1 0');
  assert.equal(say('c == [3, 7, 0, 5], c != [3, 7, 0, 5], c == [1]', [3, 7, 0, 5]), '1 0 0');
  assert.equal(say('(c + [9])[4], ([c[0], 1] * 2)[2]', [6, 7, 0, 5]), '9 6');
  assert.equal(give(`${list}var n = 0\nfor x in c { if x > 2 { n += x } }\nc[1] = 0\noutput n, c[1], sum(c)`, { c: [3, 7, 0, 5] }), '15 0 8');
  assert.equal(give('input i: 2\nvar a = [0] * 4\na[i] = 5\noutput a[0], a[1], a[2], a[3]', { i: 2 }), '0 0 5 0');
});

test('sets', () => {
  const start = 'input a: 2, b: 2, c: 2\nvar s = {a}\ns |= {b, c}\noutput ';
  const say = (expr, a, b, c) => run(start + expr, { a, b, c });
  for (let row = 0; row < 64; row++) {
    const v = [row & 3, (row >> 2) & 3, row >> 4], s = new Set(v), t = new Set([1, 2]);
    assert.equal(say('len(s), sum(s), 2 in s, s == {1, 2}, len(s & {1, 2}), len(s - {1, 2}), len(s ^ {1, 2})', ...v),
      [s.size, [...s].reduce((x, y) => x + y), +s.has(2), +(s.size === 2 && s.has(1) && s.has(2)), s.intersection(t).size, s.difference(t).size, s.symmetricDifference(t).size].join(' '));
  }
  assert.equal(run(`${start.replace('output ', '')}var last = 0, n = 0`.replace(', n = 0', '') + '\nfor x in s { last = last * 4 + x }\noutput last', { a: 3, b: 1, c: 3 }), '7');
  assert.equal(run('input a\nvar s = {}\nif a { s |= {"X"} }\noutput "x" in s', { a: 1 }), '1');
  assert.throws(() => run('input a\noutput {a}'), /a set can not be an answer/);
  assert.throws(() => run('input a\noutput {a}[0]'), /a set has no order/);
  assert.throws(() => run('input a: 10\noutput len({a})'), /room for 256 different values/);
});

test('text in and text out', () => {
  const say = (body, w) => give(`input w: text[4]\n${body}`, { w });
  assert.equal(say('output w', 'HI'), 'HI');
  assert.equal(say('output w', ''), '_');
  assert.equal(say('output w == "hi", w == "HIT", w != "HI", len(w)', 'HI'), '1 0 0 4');
  assert.equal(say('output "AB" in w, "A" in w, w[3] in "XYZ"', 'XABY'), '1 1 1');
  assert.equal(say('output "SAY " + w', 'NO'), 'SAY NO');
  assert.equal(say('output code(w[0]), char((code(w[1]) + 1) % 32), word = w', 'A.'), '1 , word=A.');
  assert.equal(say('var n = 0\nfor c in w { if c in "AEIOU" { n += 1 } }\noutput n', 'AXE'), '2');
  assert.equal(say('if w[0] == "A" { output "NONE" }\noutput w', 'ABC'), 'NONE');
  assert.equal(say('if w[0] == "A" { output "NONE" }\noutput w', 'BC'), 'BC');
  assert.equal(run('input n: 2\noutput "HI" + char(n + 1)', { n: 2 }), 'HIC');
  assert.throws(() => say('output code("AB")', ''), /needs one letter/);
  assert.throws(() => say('output w + 1', ''), /only texts/);
  assert.throws(() => say('output w * w', ''), /does not work with a text/);
  assert.throws(() => parse('input w: text\noutput w'), /how many characters/);
});

test('names that exist on Object.prototype are ordinary names', () => {
  assert.equal(run('input constructor, toString\noutput constructor + toString', { constructor: 1, toString: 1 }), '2');
});
