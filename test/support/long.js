// Arithmetic on numbers that are kept as binary digits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../../src/lang.js';
import { analyze, answer } from '../../src/symbolic.js';

export const checkLong = (part, parts) => test('long numbers give the same results as plain JavaScript', () => {
  const div = (a, b) => Math.floor(a / b), mod = (a, b) => a - b * Math.floor(a / b);
  const cases = {
    'a + b * 3': (a, b) => a + b * 3, 'a - b - 70000': (a, b) => a - b - 70000, 'abs(a - b)': (a, b) => Math.abs(a - b), 'max(a, b) - min(a, b * 2)': (a, b) => Math.max(a, b) - Math.min(a, b * 2),
    '(a - b) / 7': (a, b) => div(a - b, 7), '(a - b) % 7': (a, b) => mod(a - b, 7), '(a + b) / 16': (a, b) => div(a + b, 16), '(a & b) + (a | b)': (a, b) => a + b, 'a ^ b ^ 21845': (a, b) => a ^ b ^ 21845,
    'if a + b > 100000 then a - b else b << 2': (a, b) => (a + b > 100000 ? a - b : b * 4), '-a + (b >> 3)': (a, b) => -a + (b >> 3), '(a + b)[16] * 1000 + (a == b) + (a + 1 != b)': (a, b) => (a + b >> 16) * 1000 + (a === b) + (a + 1 !== b), 'a + b <= 65535': (a, b) => +(a + b <= 65535),
  };
  const pairs = [[0, 0], [65535, 65535], [0, 65535], [65535, 0], [40000, 40000], [40000, 40001], ...Array.from({ length: 60 }, (_, i) => [(i * 48271) % 65536, (i * i * 7919 + 13) % 65536])];
  for (const [expr, js] of Object.entries(cases).filter((_, i) => i % parts === part)) {
    const a = analyze(parse(`input a: 16, b: 16\noutput ${expr}`));
    for (const [x, y] of pairs) assert.equal(answer(a, a.variables.map((v) => ((v.input === 'a' ? x : y) >> v.bit) & 1)), String(js(x, y) + 0), `${expr} for ${x}, ${y}`);
  }
});
