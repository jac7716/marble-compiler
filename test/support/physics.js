import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKernel } from '../../src/kernel.js';
import { compile } from '../../src/compile.js';
import { stressTest } from '../../src/sim.js';
import { EXAMPLES } from '../../examples/examples.js';

const kernel = await loadKernel();

/** Every input, dropped `perInput` times under varied conditions, must land right. */
export function checkDrops(id, { marble = 16, perInput = 15, seed = 1, source } = {}) {
  test(`${id}, ${marble} mm marble: every input lands in the right bin`, () => {
    const machine = compile(kernel, source ?? EXAMPLES.find((e) => e.id === id).source, { marble });
    let r;
    for (r of stressTest(machine, { perInput, seed }));
    assert.deepEqual({ wrong: r.wrong, stuck: r.stuck }, { wrong: 0, stuck: 0 }, JSON.stringify(r.failures[0]));
    assert.equal(r.runs, machine.table.length * perInput);
  });
}
