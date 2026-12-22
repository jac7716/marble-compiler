#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadKernel } from './kernel.js';
import { compile } from './compile.js';
import { stressTest } from './sim.js';
import { printFiles } from './export.js';

const USAGE = `usage: marblec <program.marble> [options]
  -o, --out <folder>   write STL files and assembly notes here
      --marble <mm>    marble diameter, 10 to 25 (default 16)
      --shape <kind>   flat (one board), deep (tracks cross) or auto (default)
      --drops <n>      simulated drops per input tested (default 5, 0 to skip)`;

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string', short: 'o' }, marble: { type: 'string', default: '16' }, drops: { type: 'string', default: '5' }, shape: { type: 'string', default: 'auto' }, help: { type: 'boolean', short: 'h' } },
  });
  if (!['auto', 'flat', 'deep'].includes(values.shape)) throw new Error('--shape must be flat, deep or auto');
  if (values.help || positionals.length !== 1) { console.log(USAGE); process.exit(values.help ? 0 : 1); }
  const kernel = await loadKernel();
  const machine = compile(kernel, readFileSync(positionals[0], 'utf8'), { marble: Number(values.marble), shape: values.shape });
  const { diagram, plan, flatLanes } = machine;
  console.log(`lanes     ${diagram.width}${machine.kind === 'deep' ? ` (${flatLanes ?? 'more than 64'} on a flat board)` : ''}, tried ${diagram.tried} arrangements`);
  console.log(`switches  ${diagram.switches} on ${plan.rows.filter((r) => r.switches.length).length} sliders`);
  console.log(`size      ${plan.layers} board${plan.layers > 1 ? 's' : ''}, ${Math.ceil(plan.width)} x ${Math.ceil(plan.height)} mm`);
  if (Number(values.drops) > 0) {
    let r;
    for (r of stressTest(machine, { perInput: Number(values.drops) }));
    console.log(`simulated ${r.runs} drops: ${r.correct} correct, ${r.wrong} wrong, ${r.stuck} stuck`);
    if (r.correct !== r.runs) process.exitCode = 2;
  }
  if (values.out) {
    mkdirSync(values.out, { recursive: true });
    const files = printFiles(kernel, machine);
    for (const f of files) writeFileSync(join(values.out, f.name), f.data);
    console.log(`wrote     ${files.length} files to ${values.out}`);
  }
} catch (error) {
  console.error(`${error.name === 'CompileError' ? 'error' : 'failed'}: ${error.message}`);
  process.exitCode = 1;
}
