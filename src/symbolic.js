// Runs a program on every input at once.
//
// A value that depends on the inputs is stored as a decision diagram: a graph
// that tests input bits and ends in a plain value. Equal graphs are always the
// same node, so loops that keep little state stay small however many inputs
// there are. Nothing here ever lists all 2^n inputs.
import { CompileError, BUILTINS, bitVariables } from './lang.js';

class TooBig extends Error {}

export class Diagrams {
  constructor(variables, limit = 400_000) {
    this.count = variables;
    this.limit = limit;
    this.level = []; this.low = []; this.high = []; this.value = [];
    this.terminals = new Map(); this.unique = new Map(); this.memo = new Map();
  }

  constant(value) {
    const key = value?.poison ? `!${value.poison}` : `${typeof value}:${value}`;
    let id = this.terminals.get(key);
    if (id === undefined) { id = this.add(this.count, -1, -1, value); this.terminals.set(key, id); }
    return id;
  }

  add(level, low, high, value) {
    if (this.level.length >= this.limit) throw new TooBig();
    this.level.push(level); this.low.push(low); this.high.push(high); this.value.push(value);
    return this.level.length - 1;
  }

  node(level, low, high) {
    if (low === high) return low;
    const key = (low * 2 ** 21 + high) * 32 + level;
    let id = this.unique.get(key);
    if (id === undefined) { id = this.add(level, low, high, undefined); this.unique.set(key, id); }
    return id;
  }

  bit(level) { return this.node(level, this.constant(0), this.constant(1)); }
  isConstant(id) { return this.level[id] === this.count; }

  cache(name) {
    if (!this.memo.has(name)) this.memo.set(name, new Map());
    return this.memo.get(name);
  }

  /** Combine two diagrams value by value. `name` must identify `fn`. */
  combine(name, fn, a, b) {
    const cache = this.cache(name), { level, low, high } = this;
    const go = (x, y) => {
      if (level[x] === this.count && level[y] === this.count) return this.constant(fn(this.value[x], this.value[y]));
      const key = x * 2 ** 22 + y;
      let r = cache.get(key);
      if (r === undefined) {
        if (cache.size > this.limit * 4) throw new TooBig();
        const top = Math.min(level[x], level[y]), sx = level[x] === top, sy = level[y] === top;
        r = this.node(top, go(sx ? low[x] : x, sy ? low[y] : y), go(sx ? high[x] : x, sy ? high[y] : y));
        cache.set(key, r);
      }
      return r;
    };
    return go(a, b);
  }

  /** Where `cond` is true take `yes`, elsewhere take `no`. */
  choose(cond, yes, no) {
    if (yes === no && !this.hasPoison(cond)) return yes;
    const { level, low, high } = this, cache = this.cache('choose');
    const go = (c, y, n) => {
      if (level[c] === this.count) {
        const v = this.value[c];
        return v?.poison ? c : v ? y : n;
      }
      const key = `${c},${y},${n}`;
      let r = cache.get(key);
      if (r === undefined) {
        const top = Math.min(level[c], level[y], level[n]);
        const side = (next) => go(...[c, y, n].map((x) => (level[x] === top ? next[x] : x)));
        r = this.node(top, side(low), side(high));
        cache.set(key, r);
      }
      return r;
    };
    return go(cond, yes, no);
  }

  hasPoison(id) {
    const cache = this.cache('poison');
    const go = (x) => {
      if (this.isConstant(x)) return Boolean(this.value[x]?.poison);
      if (!cache.has(x)) cache.set(x, go(this.low[x]) || go(this.high[x]));
      return cache.get(x);
    };
    return go(id);
  }

  /** The diagram with one input bit fixed. */
  restrict(id, target, bit) {
    if (this.level[id] > target) return id;
    if (this.level[id] === target) return bit ? this.high[id] : this.low[id];
    const cache = this.cache(target * 2 + bit);
    let r = cache.get(id);
    if (r === undefined) {
      r = this.node(this.level[id], this.restrict(this.low[id], target, bit), this.restrict(this.high[id], target, bit));
      cache.set(id, r);
    }
    return r;
  }

  size(id) {
    const seen = new Set(), stack = [id];
    while (stack.length) {
      const x = stack.pop();
      if (seen.has(x)) continue;
      seen.add(x);
      if (!this.isConstant(x)) stack.push(this.low[x], this.high[x]);
    }
    return seen.size;
  }
}

const NUMERIC = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b,
  '/': (a, b) => Math.floor(a / b), '%': (a, b) => ((a % b) + b) % b,
  '&': (a, b) => a & b, '|': (a, b) => a | b, '^': (a, b) => a ^ b,
  '<<': (a, b) => a << b, '>>': (a, b) => a >> b,
  '<': (a, b) => +(a < b), '<=': (a, b) => +(a <= b), '>': (a, b) => +(a > b), '>=': (a, b) => +(a >= b),
  bit: (a, b) => (b < 0 || b > 52 ? 0 : Math.floor(a / 2 ** b) & 1), ...BUILTINS,
};
const MAX_STEPS = 50_000;

/** order[level] is the index of the variable tested at that level. */
function execute(program, variables, order, limit) {
  const dd = new Diagrams(variables.length, limit);
  const levelOf = [];
  order.forEach((v, level) => { levelOf[v] = level; });
  const touched = new Set();
  let steps = 0;
  const ZERO = dd.constant(0), ONE = dd.constant(1);

  // A mistake only matters if some input really reaches it, so it travels as a
  // poisoned value and is reported if it ends up in the output.
  const poison = (message, pos) => dd.constant({ poison: `line ${pos.line}, column ${pos.col}: ${message}` });
  const inputs = Object.fromEntries(program.inputs.map(({ name }) => [name, {
    bits: variables.map((v, i) => ({ v, i })).filter((x) => x.v.input === name).sort((a, b) => a.v.bit - b.v.bit).map((x) => x.i),
  }]));
  const useBit = (i) => { touched.add(i); return dd.bit(levelOf[i]); };

  const operate = (op, pos, a, b) => {
    const at = `${pos.line}:${pos.col}`;
    return dd.combine(`${op}@${at}`, (x, y) => {
      if (x?.poison) return x;
      if (y?.poison) return y;
      if (op === '==') return +(x === y);
      if (op === '!=') return +(x !== y);
      const fail = (m) => ({ poison: `line ${pos.line}, column ${pos.col}: ${m}` });
      if (typeof x !== 'number') return fail(`expected a number, found "${x}"`);
      if (typeof y !== 'number') return fail(`expected a number, found "${y}"`);
      if ((op === '/' || op === '%') && y === 0) return fail('division by zero');
      const r = NUMERIC[op](x, y);
      return Number.isSafeInteger(r) ? r + 0 : fail('this number gets too big');
    }, a, b);
  };
  const truth = (id, pos) => operate('!=', pos, operate('+', pos, id, ZERO), ZERO);

  // Values are a diagram id, an unread input { bits }, or an array { items }.
  const scalar = (value, pos) => {
    if (typeof value === 'number') return value;
    if (value.items) throw new CompileError('expected a single value, found a list', pos);
    if (value.id === undefined) {
      value.id = value.bits.map((i, k) => operate('*', pos, useBit(i), dd.constant(2 ** k))).reduce((a, b) => operate('+', pos, a, b));
    }
    return value.id;
  };
  const known = (id, what, pos) => {
    if (!dd.isConstant(id)) throw new CompileError(`${what} cannot depend on the inputs`, pos);
    const v = dd.value[id];
    if (v?.poison) throw new CompileError(v.poison);
    if (typeof v !== 'number') throw new CompileError(`${what} must be a number`, pos);
    return v;
  };
  const merge = (cond, yes, no, pos) => {
    if (yes.items || no.items) {
      if (yes.items?.length !== no.items?.length) throw new CompileError('both choices must be lists of the same length', pos);
      return { items: yes.items.map((y, i) => merge(cond, y, no.items[i], pos)) };
    }
    return dd.choose(cond, scalar(yes, pos), scalar(no, pos));
  };
  const pick = (items, index, pos) => items.slice(0, -1).reduceRight(
    (rest, item, k) => merge(operate('==', pos, index, dd.constant(k)), item, rest, pos), items.at(-1));

  const find = (env, name) => { for (let e = env; e; e = e.parent) if (e.names.has(name)) return e.names; return null; };
  const child = (parent) => ({ names: new Map(), parent });

  const evaluate = (node, env) => {
    const { pos } = node, value = (n) => scalar(evaluate(n, env), n.pos ?? pos);
    switch (node.type) {
      case 'literal': return dd.constant(node.value);
      case 'name': return find(env, node.name).get(node.name);
      case 'array': return { items: node.items.map((n) => evaluate(n, env)) };
      case 'if': {
        const cond = truth(value(node.cond), node.cond.pos ?? pos);
        if (cond === ONE) return evaluate(node.yes, env);
        if (cond === ZERO) return evaluate(node.no, env);
        return merge(cond, evaluate(node.yes, env), evaluate(node.no, env), pos);
      }
      case 'unary': return node.op === '-' ? operate('-', pos, ZERO, value(node.arg)) : operate('==', pos, truth(value(node.arg), pos), ZERO);
      case 'index': {
        const target = evaluate(node.arg, env), index = value(node.index);
        if (target.items) {
          const { items } = target;
          if (!items.length) throw new CompileError('this list is empty', pos);
          if (dd.isConstant(index)) {
            const k = known(index, 'the position', pos);
            return k >= 0 && k < items.length ? items[k] : poison(`position ${k} is outside a list of ${items.length}`, pos);
          }
          const inside = operate('&', pos, operate('>=', pos, index, ZERO), operate('<', pos, index, dd.constant(items.length)));
          const found = pick(items, index, pos);
          return found.items ? found : dd.choose(inside, found, poison(`this position can fall outside a list of ${items.length}`, pos));
        }
        if (target.bits && dd.isConstant(index)) {
          // Reading one bit of an input never needs the whole number.
          const k = known(index, 'the bit', pos);
          return target.bits[k] === undefined ? ZERO : useBit(target.bits[k]);
        }
        return operate('bit', pos, scalar(target, pos), index);
      }
      case 'call': {
        if (node.builtin) {
          const [a, b = ZERO] = node.args.map(value);
          return operate(node.name, pos, a, b);
        }
        const fn = find(env, node.name).get(node.name), local = child(fn.env);
        fn.params.forEach((p, i) => local.names.set(p, evaluate(node.args[i], env)));
        run(fn.body, local, ONE);
        return evaluate(fn.value, local);
      }
      case 'binary': {
        if (node.op === '&&' || node.op === '||') {
          const left = truth(value(node.left), pos), stop = node.op === '&&' ? ZERO : ONE;
          if (left === stop) return stop;
          const right = truth(value(node.right), pos);
          return node.op === '&&' ? dd.choose(left, right, ZERO) : dd.choose(left, ONE, right);
        }
        return operate(node.op, pos, value(node.left), value(node.right));
      }
    }
  };

  // `guard` says for which inputs the current statement really runs.
  const run = (body, env, guard) => {
    for (const s of body) {
      if (++steps > MAX_STEPS) throw new CompileError('the program runs for too many steps', s.pos);
      if (s.type === 'fn') env.names.set(s.name, { ...s, env });
      else if (s.type === 'define') env.names.set(s.name, evaluate(s.value, env));
      else if (s.type === 'assign') {
        const names = find(env, s.name), old = names.get(s.name), value = evaluate(s.value, env);
        if (!s.index) { names.set(s.name, guard === ONE ? value : merge(guard, value, old, s.pos)); continue; }
        if (!old.items) throw new CompileError(`"${s.name}" is not a list`, s.pos);
        const index = scalar(evaluate(s.index, env), s.pos), size = old.items.length;
        if (dd.isConstant(index)) {
          const k = known(index, 'the position', s.pos);
          if (!(k >= 0 && k < size)) throw new CompileError(`position ${k} is outside a list of ${size}`, s.pos);
        }
        names.set(s.name, { items: old.items.map((item, k) => {
          const here = dd.choose(guard, operate('==', s.pos, index, dd.constant(k)), ZERO);
          return here === ZERO ? item : merge(here, value, item, s.pos);
        }) });
      } else if (s.type === 'when') {
        const cond = truth(scalar(evaluate(s.cond, env), s.pos), s.pos);
        const yes = dd.choose(guard, cond, ZERO), no = dd.choose(guard, dd.choose(cond, ZERO, ONE), ZERO);
        if (yes !== ZERO) run(s.yes, child(env), yes);
        if (no !== ZERO) run(s.no, child(env), no);
      } else if (s.type === 'for') {
        const from = known(scalar(evaluate(s.from, env), s.pos), 'the start of a loop', s.pos);
        const to = known(scalar(evaluate(s.to, env), s.pos), 'the end of a loop', s.pos);
        for (let i = from; s.step > 0 ? i <= to : i >= to; i += s.step) {
          if (++steps > MAX_STEPS) throw new CompileError('the program runs for too many steps', s.pos);
          const inner = child(env);
          inner.names.set(s.name, dd.constant(i));
          run(s.body, inner, guard);
        }
      }
    }
  };

  const env = child(null);
  for (const [name, value] of Object.entries(inputs)) env.names.set(name, value);
  try {
    run(program.body, env, ONE);
    const named = program.outputs.length > 1;
    const root = program.outputs.map(({ name, value }) => {
      const id = scalar(evaluate(value, env), value.pos ?? { line: 1, col: 1 });
      return dd.combine(`label:${named ? name : ''}`, (x) => (x?.poison ? x : named && name ? `${name}=${x}` : String(x)), id, ZERO);
    }).reduce((a, b) => dd.combine('join', (x, y) => (x?.poison ? x : y?.poison ? y : `${x} ${y}`), a, b));
    return { dd, root, order };
  } catch (error) {
    if (error instanceof TooBig) return { touched: [...touched] };
    throw error;
  }
}

/**
 * Run the program symbolically. The order in which bits are tested can make
 * intermediate values huge or tiny, so several sensible orders are tried.
 */
export function analyze(program) {
  const variables = bitVariables(program), n = variables.length;
  const natural = variables.map((_, i) => i);
  const by = (key) => [...natural].sort((a, b) => key(variables[a]) - key(variables[b]) || a - b);
  const candidates = [natural, by((v) => -v.bit), by((v) => v.bit), [...natural].reverse()];
  let best = null;
  for (let c = 0; c < candidates.length; c++) {
    const result = execute(program, variables, candidates[c], 400_000);
    if (c === 0 && result.touched) candidates.push([...result.touched, ...natural.filter((i) => !result.touched.includes(i))]);
    if (result.dd && (!best || result.dd.size(result.root) < best.dd.size(best.root))) best = result;
    if (best && best.dd.level.length < 20_000) break;
  }
  if (!best) {
    throw new CompileError('this program keeps too many different values at once. Reading a number one bit at a time, as in "for i in 7 downto 0 { … n[i] … }", keeps machines small');
  }
  const { dd, root, order } = best;
  if (dd.hasPoison(root)) {
    // Follow the diagram to an input that triggers the mistake.
    const bits = new Array(n).fill(0);
    let id = root;
    while (!dd.isConstant(id)) {
      const high = !dd.hasPoison(dd.low[id]);
      bits[order[dd.level[id]]] = +high;
      id = high ? dd.high[id] : dd.low[id];
    }
    throw new CompileError(`${dd.value[id].poison} when ${describeInput(program, variables, bits)}`);
  }
  return { variables, dd, root, order };
}

/** bits[v] is the value of variable v. */
export function answer({ dd, root, order }, bits) {
  let id = root;
  while (!dd.isConstant(id)) id = bits[order[dd.level[id]]] ? dd.high[id] : dd.low[id];
  return dd.value[id];
}

export const inputValue = (variables, name, bits) => variables.reduce((sum, v, i) => sum + (v.input === name && bits[i] ? v.weight : 0), 0);
export const describeInput = (program, variables, bits) => program.inputs.map(({ name }) => `${name}=${inputValue(variables, name, bits)}`).join(', ');
