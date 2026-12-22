import { parse, truthTable, CompileError } from './lang.js';
import { optimize } from './diagram.js';
import { dimensions, layout } from './layout.js';
import { channelRegion } from './geometry.js';

const MAX_LANES = 64;

/** Source code in, machine out. `kernel` is an initialised manifold-3d module. */
export function compile(kernel, source, { marble = 16 } = {}) {
  if (!(marble >= 10 && marble <= 25)) throw new CompileError('the marble must be 10 to 25 mm across');
  const program = parse(source);
  const { variables, table, labels } = truthTable(program);
  const search = optimize(table, variables.length);
  if (search.best.width > MAX_LANES) {
    throw new CompileError(`this machine would be ${search.best.width} lanes wide; the limit is ${MAX_LANES}. Try fewer input bits or fewer different answers`);
  }
  const plan = layout(search.best, dimensions(marble));
  return { program, variables, table, labels, search, diagram: search.best, plan, region: channelRegion(kernel, plan) };
}
