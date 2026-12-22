import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKernel } from '../../src/kernel.js';
import { compile } from '../../src/compile.js';
import { stressTest, testInputs } from '../../src/sim.js';
import { EXAMPLES } from '../../examples/examples.js';

const kernel = await loadKernel();

/**
 * Drop marbles under varied conditions. Small programs are tested on every
 * input, larger ones on enough inputs to use every track in the machine.
 */
export function checkDrops(id, { marble = 16, perInput = 6, seed = 1, source, shape = 'auto', inputs: most = Infinity } = {}) {
  test(`${id}, ${marble} mm, ${shape}: marbles land in the right bin`, () => {
    const machine = compile(kernel, source ?? EXAMPLES.find((e) => e.id === id).source, { marble, shape });
    const inputs = testInputs(machine, 64).slice(0, most);
    let r;
    for (r of stressTest(machine, { perInput, seed, inputs }));
    assert.deepEqual({ wrong: r.wrong, stuck: r.stuck }, { wrong: 0, stuck: 0 }, JSON.stringify(r.failures[0]));
    assert.equal(r.runs, inputs.length * perInput);
  });
}
