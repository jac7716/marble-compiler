import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKernel } from '../../src/kernel.js';
import { compileAll } from '../../src/chain.js';
import { createWorld, createRuns } from '../../src/sim.js';
import { chainFiles } from '../../src/export.js';
import { rng } from '../../src/diagram.js';

const kernel = await loadKernel();

/** Run a whole chain with marbles. Every step gets what the marbles before it said. */
export function checkChain(name, source, js, { runs = 12, build = 'auto', memory = false } = {}) {
  test(`${name}: the chain gives the right answer`, () => {
    const all = compileAll(kernel, source, { build, memory }), worlds = all.machines.map((m) => createWorld(m)), random = rng(4);
    assert.equal(all.designs.build, 'chain');
    if (memory) assert.ok(all.machines.some((m) => m.diagram.memory));
    for (let i = 0; i < runs; i++) {
      const values = Object.fromEntries(all.program.inputs.map((x) => [x.name, Math.floor(random() * 2 ** x.width)])), known = { ...values };
      let said;
      for (const s of all.chain.steps) {
        const machine = all.machines[s.machine], own = Object.fromEntries(s.inputs.map((n, k) => [n, s.from[k].value ?? known[s.from[k].input]]));
        const bits = machine.variables.map((v) => Math.floor(own[v.input] / v.weight) % 2);
        const marbles = createRuns(machine, worlds[s.machine], bits, machine.marbles.map(() => ({ offset: (random() - 0.5) * 1.2 })));
        for (const m of marbles) while (!m.done) m.step();
        said = machine.read(marbles.map((m) => m.bin), marbles[0].written);
        s.outputs.forEach((o, k) => { known[o] = Number(said.split(' ')[k].split('=').at(-1)); });
      }
      assert.equal(said, String(js(values)), JSON.stringify(values));
    }
    const files = chainFiles(kernel, all).map((f) => f.name);
    assert.ok(files.includes('STEPS.txt'));
    for (const [i, p] of all.chain.programs.entries()) assert.ok(files.includes(`${i + 1}-${p.name}/ASSEMBLY.txt`));
  });
}
