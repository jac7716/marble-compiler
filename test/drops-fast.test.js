// Machines made for speed: just as correct, and really faster.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKernel } from '../src/kernel.js';
import { compile } from '../src/compile.js';
import { createWorld, drop, testInputs } from '../src/sim.js';
import { EXAMPLES } from '../examples/examples.js';
import { checkDrops } from './support/physics.js';

checkDrops('gcd', { perInput: 3, seed: 211, fast: true });
const kernel = await loadKernel();
for (const id of ['gcd', 'div7']) test(`${id}: marbles arrive sooner in the fast machine`, () => {
  const { source } = EXAMPLES.find((e) => e.id === id), times = [false, true].map((fast) => {
    const machine = compile(kernel, source, { fast }), world = createWorld(machine), inputs = testInputs(machine).slice(0, 24);
    return inputs.reduce((sum, bits) => sum + Math.max(...drop(machine, world, bits, []).map((m) => m.time)), 0) / inputs.length;
  });
  assert.ok(times[1] < 0.9 * times[0], times.join(' and '));
});
