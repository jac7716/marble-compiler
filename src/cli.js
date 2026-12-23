#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { loadKernel } from './kernel.js';
import { CompileError } from './lang.js';
import { compileAll } from './chain.js';
import { controlsOf } from './geometry.js';
import { stressTest } from './sim.js';
import { printFiles, chainFiles } from './export.js';

const USAGE = `usage: marblec <program.marble> [more.marble …] [options]
  With several files, the last one is built and can use the machines in the others.
  -o, --out <folder>   write STL files and assembly notes here
      --marble <mm>    marble diameter, 10 to 25 (default 16)
      --build <how>    one machine, a chain of separate ones, or auto (default)
      --cube           stack layers for a shape closer to a cube
      --fast           make the marbles arrive sooner, even if it takes more space
      --no-memory      never let marbles write answers on rods: more reliable, but far larger for long numbers
      --solid-back     one solid back board instead of a see-through plate
      --drops <n>      simulated drops per input tested (default 5, 0 to skip)`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string', short: 'o' }, marble: { type: 'string', default: '16' }, drops: { type: 'string', default: '5' }, build: { type: 'string', default: 'auto' }, cube: { type: 'boolean' }, fast: { type: 'boolean' }, 'no-memory': { type: 'boolean' }, 'solid-back': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help || !positionals.length || !['auto', 'one', 'chain'].includes(values.build)) { console.log(USAGE); process.exit(values.help ? 0 : 1); }
  const kernel = await loadKernel();
  const files = positionals.map((name) => ({ name, text: readFileSync(name, 'utf8').replace(/\n?$/, '\n') }));
  let all;
  try {
    all = compileAll(kernel, files.map((f) => f.text).join(''), { build: values.build, marble: Number(values.marble), cube: values.cube, fast: values.fast, memory: !values['no-memory'], clear: !values['solid-back'] });
  } catch (error) {
    // Say which file a mistake is in.
    if (files.length > 1 && error.pos) {
      let { line } = error.pos, k = 0;
      for (let n; k < files.length - 1 && line > (n = files[k].text.split('\n').length - 1); k++) line -= n;
      throw new CompileError(`${files[k].name}, ${error.message.replace(/^line \d+/, `line ${line}`)}`);
    }
    throw error;
  }
  const { chain, machines } = all;
  if (all.warning) console.log(`warning   ${all.warning}`);
  if (chain) console.log(`chain     ${machines.length} machines, ${chain.steps.length} steps: ${chain.steps.map((s) => s.call).join(', ')}`);
  for (const [i, machine] of machines.entries()) {
    if (chain) console.log(`\n${i + 1}. ${chain.programs[i].name}`);
    const { diagram, plans, marbles } = machine, controls = controlsOf(plans).map(([{ deck, slider }]) => plans[deck].sliders[slider]);
    const count = (kind) => controls.filter((s) => s.kind === kind).length;
    console.log(`columns   ${diagram.width}, tried ${diagram.tried} arrangements`);
    console.log(`switches  ${count('depth')} forward/back sliders, ${count('rod')} rods with flaps, ${count('side')} left/right sliders, ${count('fan')} fan sliders`);
    const base = marbles.find((m) => m.base)?.base;
    console.log(`marbles   ${marbles.length}, on ${plans.length} deck(s)${base ? `, each a digit in base ${base}` : ''}`);
    if (diagram.memory) console.log(`memory    ${plans[0].writers.length} rods that the marble writes the answer on, in binary`);
    console.log(`time      about ${machine.seconds.toFixed(1)} s for the slowest marble`);
    if (!diagram.memory) console.log(`answers   ${plans.reduce((n, p) => n + p.bins.length, 0)} bins`);
    console.log(`size      length ${Math.ceil(machine.width)} x width ${Math.ceil(machine.depth)} x height ${Math.ceil(machine.height)} mm, ${Math.round(machine.parts.reduce((sum, p) => sum + p.volume, 0) / 1000)} cm3 of plastic if solid`);
    if (Number(values.drops) > 0) {
      let r;
      for (r of stressTest(machine, { perInput: Number(values.drops) }));
      console.log(`simulated ${r.runs} drops: ${r.correct} correct, ${r.wrong} wrong, ${r.stuck} stuck`);
      if (r.correct !== r.runs) process.exitCode = 2;
    }
  }
  if (values.out) {
    const made = chain ? chainFiles(kernel, all) : printFiles(kernel, machines[0]);
    for (const f of made) { const path = join(values.out, f.name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, f.data); }
    console.log(`wrote     ${made.length} files to ${values.out}`);
  }
} catch (error) {
  console.error(`${error.name === 'CompileError' ? 'error' : 'failed'}: ${error.message}`);
  process.exitCode = 1;
}
