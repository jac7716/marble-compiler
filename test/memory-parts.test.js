// The rods that remember, as parts to print.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/compile.js';
import { loadKernel } from '../src/kernel.js';
import { buildParts } from '../src/geometry.js';
import { printFiles } from '../src/export.js';

const kernel = await loadKernel();
test('every rod can turn without touching anything, and is in the download', () => {
  for (const [marble, clear] of [[16, false], [25, true]]) {
    const machine = compile(kernel, 'input a: 14\noutput q = a / 3, r = a % 3', { marble, clear, memory: true });
    assert.deepEqual(buildParts(kernel, machine.plan, machine.variables, { check: true, clear }).flatMap((p) => p.problems), []);
  }
  const files = printFiles(kernel, compile(kernel, 'input a: 8, b: 8\noutput a + b', { memory: true })), text = new TextDecoder().decode(files.at(-1).data);
  assert.equal(files.filter((f) => f.name.startsWith('memory-')).length, 9);
  assert.match(text, /bit 8: 0 or \+256/);
  assert.match(text, /of glass/);
  assert.equal(compile(kernel, 'input a: 8, b: 8\noutput a + b', { marble: 12.7 }).diagram.memory, undefined, 'too small for rods');
});
