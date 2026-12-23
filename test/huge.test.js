import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/lang.js';
import { analyze, answer } from '../src/symbolic.js';
import { design } from '../src/compile.js';
import { landing } from '../src/diagram.js';

// Hundreds of columns: only tried because nothing else fits.
for (const source of ['input a: 12\noutput a * a', 'input a: 12\noutput a * a * a']) {
  test(`a huge machine is right for every input: ${source.split('\n')[1]}`, () => {
    const analysis = analyze(parse(source)), diagram = design(source, {}, analysis);
    assert.ok(diagram.huge);
    if (diagram.marbles?.length > 1) return assert.fail('expected one marble');
    for (let i = 0; i < 4096; i++) {
      const bits = analysis.variables.map((_, v) => (i >> v) & 1);
      assert.equal(String(landing(diagram, bits)), answer(analysis, bits));
    }
  });
}
