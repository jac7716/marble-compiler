import { parse, CompileError } from './lang.js';
import { analyze, answer } from './symbolic.js';
import { plans, MAX_LANES } from './diagram.js';
import { dimensions, layout } from './layout.js';
import { buildParts } from './geometry.js';

const bulk = (plan) => plan.width * plan.height * (plan.dim.behind(plan.layers - 1) + plan.dim.track + 5.4);

/**
 * Source code in, machine out. `kernel` is an initialised manifold-3d module.
 * `shape` is 'flat' (one board), 'deep' (tracks may cross) or 'auto', which
 * builds whichever is smaller.
 */
export function compile(kernel, source, { marble = 16, shape = 'auto' } = {}) {
  if (!(marble >= 10 && marble <= 25)) throw new CompileError('the marble must be 10 to 25 mm across');
  const program = parse(source), analysis = analyze(program), dim = dimensions(marble);
  const found = plans(analysis);
  const options = Object.entries(found).filter(([kind]) => shape === 'auto' || kind === shape)
    .map(([kind, diagram]) => ({ kind, diagram, plan: layout(diagram, dim) }))
    .sort((a, b) => bulk(a.plan) - bulk(b.plan));
  if (!options.length) {
    throw new CompileError(`this machine would be more than ${MAX_LANES} lanes wide. ${shape === 'flat' ? 'Let tracks cross, or use' : 'Try'} fewer input bits or fewer different answers`);
  }
  const { kind, diagram, plan } = options[0];
  for (const bin of plan.bins) bin.label = analysis.dd.value[bin.fn];
  return {
    program, variables: analysis.variables, diagram, plan, kind,
    flatLanes: found.flat?.width ?? null, // null: more than MAX_LANES
    answer: (bits) => answer(analysis, bits),
    parts: buildParts(kernel, plan, analysis.variables),
  };
}
