import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKernel } from '../../src/kernel.js';
import { compile } from '../../src/compile.js';
import { stressTest, testInputs } from '../../src/sim.js';
import { EXAMPLES } from '../../examples/examples.js';

const kernel = await loadKernel();

/**
 * Drop marbles under varied conditions. Small programs are tested on every
 * input, larger ones on enough inputs to use every track in the machine. A slow test can
 * be split into `parts` that run side by side.
 */
export function checkDrops(id, { marble = 16, perInput = 6, seed = 1, source, part = 0, parts = 1, limit = 64, ...options } = {}) {
  test(`${id}, ${marble} mm${Object.entries(options).map(([k, v]) => `, ${k} ${v}`).join('')}${parts > 1 ? `, part ${part + 1} of ${parts}` : ''}: marbles give the right answer`, () => {
    const machine = compile(kernel, source ?? EXAMPLES.find((e) => e.id === id).source, { marble, ...options });
    const inputs = testInputs(machine, limit).filter((_, i) => i % parts === part);
    let r;
    for (r of stressTest(machine, { perInput, seed, inputs }));
    assert.deepEqual({ wrong: r.wrong, stuck: r.stuck }, { wrong: 0, stuck: 0 }, JSON.stringify(r.failures[0]));
    assert.equal(r.runs, inputs.length * perInput);
  });
}
