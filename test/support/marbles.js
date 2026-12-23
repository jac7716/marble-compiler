// Checks machines with several marbles without any physics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../../src/lang.js';
import { analyze, answer } from '../../src/symbolic.js';
import { design } from '../../src/compile.js';
import { landing, route, coveringInputs, rng } from '../../src/diagram.js';
import { read, untag } from '../../src/marbles.js';

/** What all marbles of a machine say together. */
function result({ decks, split, marbles }, whole, bits, analysis) {
  const labels = [];
  split.forEach((own, deck) => own.forEach((m, start) => {
    const { marble, label } = untag(landing(decks?.[deck] ?? whole, bits, start));
    assert.equal(marble, m, 'a marble ended up in a bin of another one');
    labels[m] = label;
  }));
  return read(marbles, labels, analysis);
}

export const checkMarbles = (name, source, options = {}) => test(`${name}${options.cube ? ', as a cube' : ''}: the marbles add up to the right answer`, () => {
  const analysis = analyze(parse(source)), diagram = design(source, { memory: false, ...options }, analysis), n = analysis.variables.length;
  if (!diagram.marbles) { assert.ok(options.cube, 'one marble was enough'); return; }
  const step = Math.max(1, 2 * Math.floor(2 ** n / 6000) + 1);
  // A row number has room for 52 bits; with more, the inputs are random.
  const random = rng(n), rows = n > 50 ? 6000 : Math.ceil(2 ** n / step);
  for (let i = 0; i < rows; i++) {
    const bits = analysis.variables.map((_, v) => (n > 50 ? +(random() < 0.5) : Math.floor((i * step) / 2 ** v) % 2));
    assert.equal(result(diagram, diagram, bits, analysis), answer(analysis, bits));
  }
  // The test inputs send a marble down every track of every deck.
  const inputs = coveringInputs(diagram), used = new Set();
  diagram.split.forEach((own, deck) => { for (const bits of inputs) own.forEach((_, start) => route(diagram.decks?.[deck] ?? diagram, bits, start).forEach((s, k) => used.add(`${deck},${k},${s.from},${s.layer},${s.side}`))); });
  assert.equal(used.size, (diagram.decks ?? [diagram]).flatMap((d) => d.stations.flatMap((s) => s.nodes.flatMap((x) => x.exit.flatMap((e) => e ?? [])))).length);
});
