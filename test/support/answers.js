// Checks the answers of an example against separate plain JavaScript.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../../src/lang.js';
import { analyze, answer, inputValue, inputText } from '../../src/symbolic.js';
import { EXAMPLES } from '../../examples/examples.js';
import { rng } from '../../src/diagram.js';
import { REFERENCE } from './reference.js';

/** Part `part` of `parts`, so that the examples can be spread over files that run side by side. */
export function checkAnswers(part, parts) {
  for (const { id, source } of EXAMPLES.filter((_, i) => i % parts === part)) {
    test(`${id} gives the right answer for every input`, () => {
      const program = parse(source), a = analyze(program), n = a.variables.length;
      // Every input, or a spread of them if there are millions. The step is odd, so all bits change.
      const step = n > 20 ? Math.floor(2 ** n / 60_000) * 2 + 1 : 1;
      // With over 50 bits a row number is not exact any more, so the inputs are random.
      const random = rng(n), rows = n > 50 ? 20_000 : Math.ceil(2 ** n / step);
      for (let i = 0; i < rows; i++) {
        const bits = a.variables.map((_, v) => (n > 50 ? +(random() < 0.5) : Math.floor((i * step) / 2 ** v) % 2));
        const input = Object.fromEntries([...program.inputs.map((i) => [i.name, inputValue(a.variables, i.name, bits)]), ...program.groups.map((g) => [g.name, g.text ? inputText(g, a.variables, bits) : g.items.map((name) => inputValue(a.variables, name, bits))])]);
        assert.equal(answer(a, bits), String(REFERENCE[id](input)), JSON.stringify(input, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
      }
    });
  }
}
