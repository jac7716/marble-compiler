import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, bitVariables } from '../src/lang.js';
import { analyze, answer } from '../src/symbolic.js';
import { chainOf, follow } from '../src/chain.js';
import { rng } from '../src/diagram.js';

const add = 'machine add\ninput a: 6, b: 6\noutput a + b\n', times = 'machine times\ninput a: 5, b: 5\noutput a * b\n';
const ask = (source, values) => { const a = analyze(parse(source)); return answer(a, a.variables.map((v) => Math.floor((values[v.input] ?? 0) / v.weight) % 2)); };

// Source, the right answer, and the steps there should be.
const programs = {
  'one machine used twice': [`${add}machine m\ninput a: 4, b: 4, c: 4\noutput add(add(a, b), c)`, (v) => v.a + v.b + v.c, ['add(a, b)', 'add(add1, c)']],
  'two programs into a third': [`${add}${times}machine m\ninput a: 5, b: 5\noutput times(a, b) - add(a, b)`, (v) => v.a * v.b - v.a - v.b, ['times(a, b)', 'add(a, b)', 'm(times1, add1)']],
  'a loop over a list': [`${add}machine m\ninput c[4]: 4\nvar t = 0\nfor x in c { t = add(t, x) }\noutput t % 5`, (v) => (v['c[0]'] + v['c[1]'] + v['c[2]'] + v['c[3]']) % 5, ['add(0, c[0])', 'add(add1, c[1])', 'add(add2, c[2])', 'add(add3, c[3])', 'm(add4)']],
  'several answers': ['machine divide\ninput a: 6, b: 3\noutput q = a / (b + 1), r = a % (b + 1)\nmachine m\ninput n: 6, k: 3\nlet d = divide(n, k)\noutput d[0] + d[1]', (v) => Math.floor(v.n / (v.k + 1)) + v.n % (v.k + 1), ['divide(n, k)', 'm(divide1_q, divide1_r)']],
  'an answer that is not needed': [`${add}${times}machine m\ninput a: 4, b: 4\nlet extra = times(a, b)\noutput add(a, b) > 9`, (v) => +(v.a + v.b > 9), ['add(a, b)', 'm(add1)']],
  'the same question twice': [`${add}machine m\ninput a: 4, b: 4\noutput add(a, b) * add(a, b)`, (v) => (v.a + v.b) ** 2, ['add(a, b)', 'm(add1)']],
  'inputs of its own as well': [`${times}machine m\ninput a: 4, b: 4, c: 3\noutput times(a, b) + c`, (v) => v.a * v.b + v.c, ['times(a, b)', 'm(c, times1)']],
  'only some inputs': [`${add}machine m\ninput a: 4, b: 4, double\noutput if double then add(a, a) else add(a, b)`, (v) => (v.double ? 2 * v.a : v.a + v.b), ['add(a, a)', 'add(a, b)', 'm(double, add1, add2)']],
};
for (const [name, [source, js, calls]] of Object.entries(programs)) {
  test(`chain: ${name}`, () => {
    const program = parse(source), chain = chainOf(program, { trusted: true }), parts = chain.programs.map((p) => analyze(p)), random = rng(3);
    assert.deepEqual(chain.steps.map((s) => s.call), calls);
    for (let i = 0; i < 400; i++) {
      const values = Object.fromEntries(program.inputs.map((x) => [x.name, Math.floor(random() * 2 ** x.width)]));
      const steps = follow(chain, (m, bits) => answer(parts[m], bits), (m) => parts[m].variables, values);
      assert.equal(steps.at(-1).answer, String(js(values)), JSON.stringify(values));
      assert.equal(ask(source, values), String(js(values)), 'as one machine');
    }
  });
}

test('a machine that is used often is only built once', () => {
  const { programs: all, steps } = chainOf(parse(programs['a loop over a list'][0]), { trusted: true });
  assert.equal(all.length, 2);
  assert.deepEqual(steps.map((s) => s.machine), [0, 0, 0, 0, 1]);
});

test('what cannot be a chain says why', () => {
  const fails = (source, message) => assert.throws(() => chainOf(parse(source), { trusted: true }), message);
  fails(`${add}machine m\ninput a: 4, b: 4\noutput add(a + 1, b)`, /line 6 gives "add" a value that is not simply an input/);
  fails('machine word\ninput a\noutput if a then "YES" else "NO"\nmachine m\ninput a\noutput word(a) == "YES"', /not always a number/);
  fails('machine minus\ninput a: 3, b: 3\noutput a - b\nmachine m\ninput a: 3, b: 3\noutput abs(minus(a, b))', /below zero/);
  fails('machine a\ninput x\noutput x\nmachine m\ninput y\noutput y', /does not use other machines/);
});

test('machines that use each other', () => {
  assert.equal(ask('machine yes\ninput a: 2\nif a > 1 { output "YES" }\noutput "NO"\nmachine m\ninput b: 2\noutput if yes(b) == "yes" then b * 10 else 0', { b: 3 }), '30');
  assert.equal(ask('machine shout\ninput w: text[3]\noutput w + "!"\nmachine m\ninput w: text[3]\noutput shout(w)', { 'w[0]': 8, 'w[1]': 9 }), 'HI !');
  assert.equal(ask('machine total\ninput c[3]: 2\noutput sum(c)\nmachine m\ninput x: 2\noutput total([x, 1, x])', { x: 3 }), '7');
  assert.equal(ask('machine a\ninput n: 3\nfn f(x) = x + 1\nvar n2 = f(n)\noutput n2\nmachine b\ninput n: 3\nfn f(x) = x * 2\noutput a(n) + f(n)', { n: 3 }), '10');
  assert.equal(ask('machine a\ninput n: 3\noutput n + 1\nmachine b\ninput n: 3\noutput a(n) * 2\nmachine c\ninput n: 3\noutput b(n) - a(n)', { n: 3 }), '4');
  const wrong = (source, message) => assert.throws(() => ask(source, {}), message);
  wrong(`${add}machine m\ninput a: 4\noutput add(a)`, /line 6, column 8: "add" has 2 inputs, not 1/);
  wrong(`${add}machine m\ninput a: 7\noutput add(a, 1)`, /64 does not fit "a" of "add", which goes from 0 to 63 when a=64/);
  wrong(`${add}machine m\ninput a: 4\noutput add(a - 1, 1)`, /-1 does not fit/);
  wrong(`${add}machine m\ninput a: 4\noutput add`, /is a machine; give it its inputs/);
  wrong(`${add}machine add\ninput a: 4\noutput a`, /there already is a machine "add"/);
  wrong('input a\noutput a\nmachine m\ninput a\noutput a', /needs a name/);
  wrong('machine a\ninput x\nmachine m\ninput a\noutput a', /line 3, column 1: the machine "a" needs an output/);
  wrong('machine a\ninput x\nif x { output 1 }\nmachine m\ninput x\noutput a(x)', /"a" can end here without an output when x=0/);
  wrong(`machine m\ninput a: 4\noutput late(a)\n${add}`, /unknown function "late"/);
});
