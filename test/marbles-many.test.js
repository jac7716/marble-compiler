import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMarbles } from './support/marbles.js';
import { parse } from '../src/lang.js';
import { analyze } from '../src/symbolic.js';
import { splits, mark } from '../src/marbles.js';

// More marbles than letters.
checkMarbles('sum of 32 bits', 'input a: 32, b: 32\noutput a + b');

test('after Z comes AA', () => {
  const { marbles } = splits(analyze(parse('input a: 32, b: 32\noutput a + b'))).find((w) => w.key === 'base 2');
  assert.equal(marbles.length, 33);
  assert.deepEqual([0, 25, 26, 32].map((i) => mark(marbles[i], '1')), ['A1', 'Z1', 'AA1', 'AG1']);
  assert.equal(new Set(marbles.map((m) => m.letter)).size, 33);
});
