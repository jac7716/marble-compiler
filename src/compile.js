import { parse, CompileError } from './lang.js';
import { analyze, answer } from './symbolic.js';
import { plan as arrangeAll, MAX_LANES } from './diagram.js';
import { dimensions, layout } from './layout.js';
import { buildParts } from './geometry.js';

// How far apart slider cells may be, from as close as possible to roomier.
// Closer cells make a narrower machine, but tracks then need more height.
const PITCHES = [0.6, 2.6, 4.6, 7];

const checkMarble = (marble) => { if (!(marble >= 10 && marble <= 25)) throw new CompileError('the marble must be 10 to 25 mm across'); };

function smallest(diagram, dim, limit = Infinity) {
  let best = null;
  for (const extra of PITCHES) {
    const plan = layout(diagram, dim, dim.track + dim.wall + extra, best?.area ?? limit);
    if (plan && (!best || plan.width * plan.height < best.area)) best = { plan, area: plan.width * plan.height };
  }
  return best;
}

/**
 * The slow part of compiling: search for the smallest arrangement. The result
 * is plain data, so this can run in a worker.
 */
export function design(source, { marble = 16 } = {}, analysis = analyze(parse(source))) {
  checkMarble(marble);
  const dim = dimensions(marble), diagram = arrangeAll(analysis, (d, limit) => smallest(d, dim, limit)?.area ?? Infinity);
  if (!diagram) throw new CompileError(`this machine would be more than ${MAX_LANES} columns wide. Try fewer input bits or fewer different answers`);
  return diagram;
}

/** Source code in, machine out. `kernel` is an initialised manifold-3d module. */
export function compile(kernel, source, { marble = 16, diagram } = {}) {
  checkMarble(marble);
  const program = parse(source), analysis = analyze(program);
  diagram ??= design(source, { marble }, analysis);
  const { plan } = smallest(diagram, dimensions(marble));
  for (const bin of plan.bins) bin.label = analysis.dd.value[bin.fn];
  return {
    program, variables: analysis.variables, diagram, plan,
    answer: (bits) => answer(analysis, bits),
    parts: buildParts(kernel, plan, analysis.variables),
  };
}
