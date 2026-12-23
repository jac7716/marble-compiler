// Runs a program on every input at once.
//
// A value that depends on the inputs is stored as a decision diagram: a graph
// that tests input bits and ends in a plain value. Equal graphs are always the
// same node, so loops that keep little state stay small however many inputs
// there are. Nothing here ever lists all 2^n inputs.
//
// A number with very many values, such as the sum of two 16-bit numbers, is kept
// as a list of binary digits instead, with one diagram for each. See `binary`.
import { CompileError, BUILTINS, ALPHABET, bitVariables, outputLists, total } from './lang.js';

/** Thrown when a set of diagrams outgrows its limit. Callers must handle it. */
export class TooBig extends Error {}

export class Diagrams {
  constructor(variables, limit = 400_000) {
    this.count = variables;
    this.limit = limit;
    this.level = []; this.low = []; this.high = []; this.value = [];
    this.terminals = new Map(); this.unique = Array.from({ length: variables }, () => new Map()); this.memo = new Map();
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
    const key = low * 2 ** 23 + high, unique = this.unique[level]; // at most 2^23 nodes
    let id = unique.get(key);
    if (id === undefined) { id = this.add(level, low, high, undefined); unique.set(key, id); }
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
      const key = x * 2 ** 23 + y;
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

  /** Every value changed by `fn`, which `name` must identify. */
  map(id, name, fn) {
    const cache = this.cache(`map ${name}`);
    const go = (x) => {
      if (!cache.has(x)) cache.set(x, this.isConstant(x) ? this.constant(fn(this.value[x])) : this.node(this.level[x], go(this.low[x]), go(this.high[x])));
      return cache.get(x);
    };
    return go(id);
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

  /** The same functions in a new, empty set of diagrams, with their values changed by `convert`. */
  copy(roots, convert = [(v) => v], limit = this.limit) {
    const to = new Diagrams(this.count, limit);
    const ids = roots.map((root, i) => {
      const seen = new Map(), map = convert[i] ?? convert[0];
      const go = (x) => {
        if (!seen.has(x)) seen.set(x, this.isConstant(x) ? to.constant(map(this.value[x])) : to.node(this.level[x], go(this.low[x]), go(this.high[x])));
        return seen.get(x);
      };
      return go(root);
    });
    return { dd: to, roots: ids };
  }

  /** The first path to a value that passes `test`, as [level, bit] pairs, or null. */
  find(id, test) {
    const seen = new Set(), path = [];
    const go = (x) => {
      if (this.isConstant(x)) return test(this.value[x]);
      if (seen.has(x)) return false;
      seen.add(x);
      for (const bit of [0, 1]) {
        path.push([this.level[x], bit]);
        if (go(bit ? this.high[x] : this.low[x])) return true;
        path.pop();
      }
      return false;
    };
    return go(id) ? path : null;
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

  size(id) { return this.nodes(id).size; }
  /** How many different values it can have. */
  leaves(id) { return [...this.nodes(id)].filter((x) => this.isConstant(x)).length; }

  nodes(id) {
    const seen = new Set(), stack = [id];
    while (stack.length) {
      const x = stack.pop();
      if (seen.has(x)) continue;
      seen.add(x);
      if (!this.isConstant(x)) stack.push(this.low[x], this.high[x]);
    }
    return seen;
  }
}

/** Plain bit operators only see 32 bits, so larger numbers take a detour. */
const wide = (fn) => (a, b) => ((a | 0) === a && (b | 0) === b ? fn(a, b) : Number(fn(BigInt(a), BigInt(b))));
const NUMERIC = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b,
  '/': (a, b) => Math.floor(a / b), '%': (a, b) => ((a % b) + b) % b,
  '&': wide((a, b) => a & b), '|': wide((a, b) => a | b), '^': wide((a, b) => a ^ b),
  '<<': (a, b) => Math.floor(a * 2 ** b), '>>': (a, b) => Math.floor(a / 2 ** b),
  '<': (a, b) => +(a < b), '<=': (a, b) => +(a <= b), '>': (a, b) => +(a > b), '>=': (a, b) => +(a >= b),
  bit: (a, b) => (b < 0 || b > 52 ? 0 : Math.floor(a / 2 ** b) & 1), ...BUILTINS,
};
const COMPARE = { '==': (s) => s === 0, '!=': (s) => s !== 0, '<': (s) => s < 0, '<=': (s) => s <= 0, '>': (s) => s > 0, '>=': (s) => s >= 0 };
/** The program is fine, but too much for one machine. */
export class TooLarge extends CompileError { constructor(message) { super(message); this.tooLarge = true; } }
/** For chain.js: this program cannot be split into separate machines, or needs one more step. */
export class NoChain extends Error {}
export class NextStep extends Error { constructor(step) { super('next step'); this.step = step; } }
const MAX_STEPS = 50_000, MAX_TURNS = 1000, MAX_SET = 256;
/** Numbers with fewer binary digits than this are always kept as plain values. */
const SHORT = 6;
const bad = (x) => x?.poison;
const upper = (x) => (typeof x === 'string' ? x.toUpperCase() : x);

/** Yes or no questions, and arithmetic on numbers that are kept as binary digits. */
export function arithmetic(dd) {
  const ZERO = dd.constant(0), ONE = dd.constant(1);
  // Yes or no questions, with 0 and 1 as values. A mistake wins.
  const both = (a, b) => dd.combine('both', (x, y) => (bad(x) ? x : bad(y) ? y : +(x && y)), a, b);
  const either = (a, b) => dd.combine('either', (x, y) => (bad(x) ? x : bad(y) ? y : +(x || y)), a, b);
  const differ = (a, b) => dd.combine('differ', (x, y) => (bad(x) ? x : bad(y) ? y : +(x !== y)), a, b);
  const not = (a) => differ(a, ONE);

  // Numbers as binary digits: { digits } has a diagram for each, lowest first. The
  // last one is the sign, and counts for minus its place, as in any computer.
  const trim = (digits, pos) => {
    while (digits.length > 1 && digits.at(-1) === digits.at(-2)) digits.pop();
    if (digits.length > 1020) throw new CompileError('this number gets too big', pos);
    return { digits };
  };
  const digit = ({ digits }, k) => digits[Math.min(k, digits.length - 1)];
  /** A diagram of numbers as binary digits, or null if it has other values. */
  const binary = (value) => {
    if (typeof value !== 'number') return value.digits ? value : null;
    const id = value;
    let low = 0, high = 0;
    for (const v of values(id)) { if (bad(v)) continue; if (typeof v !== 'number') return null; low = Math.min(low, v); high = Math.max(high, v); }
    let n = 1;
    while (2 ** (n - 1) <= high || -(2 ** (n - 1)) > low) n++;
    return trim(Array.from({ length: n }, (_, k) => dd.combine(`digit ${k}`, (v) => (bad(v) ? v : Math.floor(v / 2 ** k) - 2 * Math.floor(v / 2 ** (k + 1))), id, ZERO)));
  };
  const values = (id) => [...dd.nodes(id)].filter((x) => dd.isConstant(x)).map((x) => dd.value[x]);
  const plus = (a, b, carry, pos) => {
    const digits = [];
    for (let k = 0; k <= Math.max(a.digits.length, b.digits.length); k++) {
      const x = digit(a, k), y = digit(b, k), odd = differ(x, y);
      digits.push(differ(odd, carry));
      carry = either(both(x, y), both(odd, carry));
    }
    return trim(digits, pos);
  };
  const flip = (a) => ({ digits: a.digits.map(not) });
  const minus = (a, b, pos) => plus(a, flip(b), ONE, pos);
  const mux = (cond, a, b, pos) => trim(Array.from({ length: Math.max(a.digits.length, b.digits.length) }, (_, k) => dd.choose(cond, digit(a, k), digit(b, k))), pos);
  const up = (a, k) => ({ digits: [...Array(k).fill(ZERO), ...a.digits] });
  const down = (a, k) => ({ digits: k < a.digits.length ? a.digits.slice(k) : [a.digits.at(-1)] });
  const none = { digits: [ZERO] };
  const times = (a, b, pos) => {
    let sum = none;
    b.digits.forEach((d, k) => {
      if (d === ZERO) return;
      const part = { digits: up(a, k).digits.map((x) => both(x, d)) };
      sum = k === b.digits.length - 1 ? minus(sum, part, pos) : plus(sum, part, ZERO, pos);
    });
    return sum;
  };
  /** And back to a diagram with every value it can have. */
  const plain = ({ digits }) => digits.reduce((sum, d, k) => { const last = k === digits.length - 1, place = last ? -(2 ** k) : 2 ** k; return dd.combine(`place ${place}`, (s, x) => (bad(s) ? s : bad(x) ? x : s + x * place), sum, d); }, ZERO);
  /** Long division by a fixed number, from the highest digit down. */
  const divide = (a, by, pos) => {
    // The sign counts as -1, which is -1 times `by` with `by` - 1 left over.
    let rest = dd.choose(a.digits.at(-1), dd.constant(by - 1), ZERO);
    const digits = [a.digits.at(-1)];
    for (const d of a.digits.slice(0, -1).reverse()) {
      rest = dd.combine('next', (r, x) => (bad(r) ? r : bad(x) ? x : 2 * r + x), rest, d);
      digits.unshift(dd.combine(`fits ${by}`, (r) => (bad(r) ? r : +(r >= by)), rest, ZERO));
      rest = dd.combine(`left ${by}`, (r) => (bad(r) ? r : r % by), rest, ZERO);
    }
    return { whole: trim(digits, pos), rest };
  };
  const LONG = {
    '+': (a, b, pos) => plus(a, b, ZERO, pos), '-': minus, '*': (a, b, pos) => (a.digits.length < b.digits.length ? times(b, a, pos) : times(a, b, pos)),
    ...Object.fromEntries([['&', both], ['|', either], ['^', differ]].map(([op, fn]) => [op, (a, b, pos) => trim(Array.from({ length: Math.max(a.digits.length, b.digits.length) }, (_, k) => fn(digit(a, k), digit(b, k))), pos)])),
    '==': (a, b) => not(LONG['!='](a, b)), '!=': (a, b) => LONG['^'](a, b).digits.reduce(either),
    '<': (a, b, pos) => minus(a, b, pos).digits.at(-1), '>': (a, b, pos) => LONG['<'](b, a, pos), '<=': (a, b, pos) => not(LONG['<'](b, a, pos)), '>=': (a, b, pos) => not(LONG['<'](a, b, pos)),
    min: (a, b, pos) => mux(LONG['<'](a, b, pos), a, b, pos), max: (a, b, pos) => mux(LONG['<'](a, b, pos), b, a, pos),
    abs: (a, b, pos) => mux(a.digits.at(-1), minus(none, a, pos), a, pos),
  };
  const WITH_FIXED = {
    '<<': (a, k, pos) => (k >= 0 && k < 54 ? up(a, k) : null), '>>': (a, k) => (k >= 0 ? down(a, k) : null),
    bit: (a, k) => (k >= 0 ? digit(a, k) : null),
    '/': (a, d, pos) => (d > 0 ? divide(a, d, pos).whole : null), '%': (a, d, pos) => (d > 0 ? divide(a, d, pos).rest : null),
  };
  return { both, either, differ, not, trim, binary, values, plus, minus, mux, plain, none, LONG, WITH_FIXED };
}

/**
 * order[level] is the index of the variable tested at that level. With `wide`,
 * long numbers are kept as binary digits.
 */
function execute(program, variables, order, limit, wide = false) {
  const dd = new Diagrams(variables.length, limit);
  const levelOf = [];
  order.forEach((v, level) => { levelOf[v] = level; });
  const touched = new Set();
  let steps = 0;
  const ZERO = dd.constant(0), ONE = dd.constant(1);

  // A mistake only matters if some input really reaches it, so it travels as a
  // poisoned value and is reported if it ends up in the output.
  const poison = (message, pos) => dd.constant({ poison: `line ${pos.line}, column ${pos.col}: ${message}` });
  const inputs = Object.fromEntries(program.inputs.map(({ name, text }) => [name, {
    bits: variables.map((v, i) => ({ v, i })).filter((x) => x.v.input === name).sort((a, b) => a.v.bit - b.v.bit).map((x) => x.i), letter: text, name,
  }]));
  // What a chained machine gets from the ones before it, and inputs only those need.
  const { chain } = program;
  for (const name of chain?.unused ?? []) inputs[name] = { bits: [], id: ZERO, name };
  for (const { name, text, items } of chain?.groups ?? program.groups) inputs[name] = { items: items.map((i) => inputs[i]), text };
  const useBit = (i) => { touched.add(i); return dd.bit(levelOf[i]); };

  const operate = (op, pos, a, b) => {
    const at = `${pos.line}:${pos.col}`;
    return dd.combine(`${op}@${at}`, (x, y) => {
      if (x?.poison) return x;
      if (y?.poison) return y;
      // Bins are engraved in capitals, so "yes" and "YES" are the same.
      if (op === '==') return +(upper(x) === upper(y));
      if (op === '!=') return +(upper(x) !== upper(y));
      const fail = (m) => ({ poison: `line ${pos.line}, column ${pos.col}: ${m}` });
      if (typeof x !== 'number') return fail(`expected a number, found "${x}"`);
      if (typeof y !== 'number') return fail(`expected a number, found "${y}"`);
      if ((op === '/' || op === '%') && y === 0) return fail('division by zero');
      const r = NUMERIC[op](x, y);
      return Number.isSafeInteger(r) ? r + 0 : { ...fail('this number gets too big'), long: true };
    }, a, b);
  };
  const compareBits = (op, a, b) => {
    // -1, 0 or 1, decided by the highest bit that differs.
    let sign = ZERO;
    for (let k = 0; k < Math.max(a.length, b.length); k++) {
      const [x, y] = [a, b].map((bits) => (k < bits.length ? useBit(bits[k]) : ZERO));
      sign = dd.combine('compare', (now, before) => now || before, dd.combine('minus', (p, q) => p - q, x, y), sign);
    }
    return dd.combine(`sign ${op}`, (s) => +COMPARE[op](s), sign, ZERO);
  };
  const { both, either, differ, not, trim, binary: digitsOf, values, mux, plain, LONG, WITH_FIXED } = arithmetic(dd);
  /** Any number as binary digits, or null if it is something else. */
  const binary = (v) => (v.bits && v.id === undefined ? (v.letter ? null : { digits: [...v.bits.map(useBit), ZERO] }) : digitsOf(v.id ?? v));
  const isLong = (v) => (v.digits ?? (v.id === undefined && !v.letter && v.bits) ?? []).length > SHORT;
  /** Any operation. Long numbers are worked out digit by digit where that is possible. */
  const work = (op, pos, a, b, posA = pos, posB = pos) => {
    if (wide && (isLong(a) || isLong(b))) {
      let r = null;
      if (LONG[op]) {
        const x = binary(a), y = binary(b);
        if (x && y) r = LONG[op](x, y, pos);
      } else if (WITH_FIXED[op]) {
        const x = binary(a), by = b.items || b.set || b.digits ? null : dd.value[scalar(b, posB)];
        if (x && typeof by === 'number') r = WITH_FIXED[op](x, by, pos);
      }
      if (r !== null) return typeof r === 'number' || r.digits.length > SHORT ? r : scalar(trim(r.digits, pos), pos);
    }
    return operate(op, pos, scalar(a, posA), scalar(b, posB));
  };

  // Values are a diagram id, an unread input { bits }, a long number { digits },
  // a list or a text { items }, or a set { set }.
  const scalar = (value, pos) => {
    if (typeof value === 'number') return value;
    if (value.items) throw new CompileError(`expected a single value, found a ${value.text ? 'text' : 'list'}`, pos);
    if (value.set) throw new CompileError('expected a single value, found a set', pos);
    if (value.digits) {
      if (value.digits.length > 54) throw new CompileError('a number over 53 bits long only works with + - * & | ^ << >>, comparisons, min, max and abs, and / and % by a fixed number', pos);
      return plain(value);
    }
    if (value.id === undefined) {
      value.id = value.bits.map((i, k) => operate('*', pos, useBit(i), dd.constant(2 ** k))).reduce((a, b) => operate('+', pos, a, b));
      if (value.letter) value.id = dd.combine('letter', (v) => ALPHABET[v], value.id, ZERO);
    }
    return value.id;
  };
  const truth = (value, pos) => (value.digits ? value.digits.reduce(either) : ((id) => operate('!=', pos, operate('+', pos, id, ZERO), ZERO))(scalar(value, pos)));

  /** A text as a list of characters, with blanks at the end up to `size`. */
  const letters = (value, size, pos) => {
    let { items } = value;
    if (!items) {
      const id = scalar(value, pos), longest = Math.max(1, ...values(id).map((v) => (bad(v) ? 0 : String(v).length)));
      items = Array.from({ length: longest }, (_, k) => dd.combine(`letter ${k}`, (v) => (bad(v) ? v : String(v)[k]?.toUpperCase() ?? ' '), id, ZERO));
    }
    return { text: true, items: [...items, ...Array(Math.max(0, size - items.length)).fill(dd.constant(' '))] };
  };
  /** Text of a length that does not depend on the inputs. */
  const isWord = (v) => isText(v) || Boolean(v.letter) || (typeof v === 'number' && values(v).every((x) => bad(x) || (typeof x === 'string' && x.length === 1)));
  const isText = (v) => Boolean(v.text) || (typeof v === 'number' && dd.isConstant(v) && typeof dd.value[v] === 'string');
  /** The items to go through: of a list, or the characters of a text. */
  const itemsOf = (v, pos, what) => {
    if (v.items) return v.items;
    if (isText(v)) return letters(v, 0, pos).items;
    throw new CompileError(what, pos);
  };
  const equal = (a, b, pos) => {
    if (a.set || b.set) {
      if (!a.set || !b.set) throw new CompileError('a set can only be compared with a set', pos);
      return combineSets(a, b, (x, y) => not(differ(x, y))).set.values().reduce((all, e) => both(all, e.has), ONE);
    }
    if (a.text || b.text) {
      const [x, y] = [[a, b], [b, a]].map(([v, other]) => letters(v, other.items?.length ?? 0, pos)), n = Math.max(x.items.length, y.items.length);
      return letters(x, n).items.reduce((all, c, k) => both(all, operate('==', pos, scalar(c, pos), scalar(letters(y, n).items[k], pos))), ONE);
    }
    if (a.items || b.items) {
      if (!a.items || !b.items) throw new CompileError('a list can only be compared with a list', pos);
      return a.items.length === b.items.length ? a.items.reduce((all, x, k) => both(all, equal(x, b.items[k], pos)), ONE) : ZERO;
    }
    return work('==', pos, a, b);
  };

  // A set has a diagram for every value that could be in it, which says for which
  // inputs it is.
  const keyOf = (v) => `${typeof v}:${upper(v)}`;
  const combineSets = (a, b, fn) => {
    const set = new Map();
    for (const key of new Set([...a.set.keys(), ...b.set.keys()])) {
      const [x, y] = [a, b].map((s) => s.set.get(key)), has = fn(x?.has ?? ZERO, y?.has ?? ZERO);
      if (has !== ZERO) set.set(key, { value: (x ?? y).value, has });
    }
    return { set };
  };
  const setOf = (items, pos) => {
    const set = new Map();
    for (const item of items) {
      const id = scalar(item, pos), all = values(id), mistake = all.find(bad);
      if (all.length > MAX_SET) throw new CompileError(`a set has room for ${MAX_SET} different values`, pos);
      for (const value of mistake && all.length === 1 ? [0] : all.filter((v) => !bad(v))) {
        const key = keyOf(value);
        set.set(key, { value, has: either(set.get(key)?.has ?? ZERO, operate('==', pos, id, dd.constant(value))) });
      }
      if (set.size > MAX_SET) throw new CompileError(`a set has room for ${MAX_SET} different values`, pos);
    }
    return { set };
  };
  const isIn = (x, list, pos) => {
    if (list.set) { const id = scalar(x, pos); return [...list.set.values()].reduce((any, e) => either(any, both(operate('==', pos, id, dd.constant(e.value)), e.has)), ZERO); }
    const items = itemsOf(list, pos, '"in" looks through a list, a set or a text'), short = isText(list) && isText(x) ? letters(x, 0, pos).items : [x];
    // A text can be found anywhere in another one.
    let any = ZERO;
    for (let i = 0; i + short.length <= items.length; i++) any = either(any, short.reduce((all, c, k) => both(all, equal(c, items[i + k], pos)), ONE));
    return any;
  };
  /** Operators that also work on lists, sets and texts. Null if this is just about numbers. */
  const structured = (op, pos, a, b) => {
    if (op === 'in') return isIn(a, b, pos);
    if (!(a.items || a.set || b.items || b.set || (op === '+' && isWord(a) && isWord(b)))) return null;
    if (op === '==') return equal(a, b, pos);
    if (op === '!=') return not(equal(a, b, pos));
    if (a.set && b.set) {
      const fn = { '|': either, '&': both, '-': (x, y) => both(x, not(y)), '^': differ }[op];
      if (fn) return combineSets(a, b, fn);
      throw new CompileError('sets work with | (either), & (both), - (without), ^ (only one), == and "in"', pos);
    }
    if (op === '+' && !a.set && !b.set && (isWord(a) || isWord(b))) {
      if (!isWord(a) || !isWord(b)) throw new CompileError('only texts with a fixed length can be put together', pos);
      return { text: true, items: [...letters(a, 0, pos).items, ...letters(b, 0, pos).items] };
    }
    if (op === '+' && a.items && b.items) return { items: [...a.items, ...b.items] };
    if (op === '*' && (a.items ? !b.items && !b.set : b.items && !a.set)) {
      const [list, n] = a.items ? [a, b] : [b, a], count = known(scalar(n, pos), 'the length of a list', pos);
      if (count * list.items.length > 4096) throw new CompileError('this list is too long', pos);
      return { ...list, items: Array.from({ length: Math.max(0, count) }, () => list.items).flat() };
    }
    throw new CompileError(`"${op}" does not work with a ${a.set || b.set ? 'set' : a.text || b.text ? 'text' : 'list'}`, pos);
  };
  const summary = (name, a, pos) => {
    if (name === 'len') return a.set ? [...a.set.values()].reduce((n, e) => operate('+', pos, n, e.has), ZERO) : dd.constant(itemsOf(a, pos, '"len" counts a list, a set or a text').length);
    if (name === 'sum' && a.set) return [...a.set.values()].reduce((n, e) => operate('+', pos, n, operate('*', pos, e.has, dd.constant(e.value))), ZERO);
    if (name === 'code' || name === 'char') {
      return dd.combine(`${name}@${pos.line}:${pos.col}`, (v) => {
        if (bad(v)) return v;
        const fail = (m) => ({ poison: `line ${pos.line}, column ${pos.col}: ${m}` });
        if (name === 'char') return ALPHABET[v] ?? fail(`"char" needs a number from 0 to ${ALPHABET.length - 1}, not ${v}`);
        const at = String(v).length === 1 ? ALPHABET.indexOf(String(v).toUpperCase()) : -1;
        return at < 0 ? fail(`"code" needs one letter, not "${v}"`) : at;
      }, scalar(a, pos), ZERO);
    }
    const { items } = a;
    if (!items || a.text) throw new CompileError(`"${name}" of one value needs a list`, pos);
    if (!items.length) { if (name === 'sum') return ZERO; throw new CompileError('this list is empty', pos); }
    return items.reduce((x, y) => work(name === 'sum' ? '+' : name, pos, x, y));
  };
  const known = (id, what, pos) => {
    if (!dd.isConstant(id)) throw new CompileError(`${what} cannot depend on the inputs`, pos);
    const v = dd.value[id];
    if (v?.poison) throw new CompileError(v.poison);
    if (typeof v !== 'number') throw new CompileError(`${what} must be a number`, pos);
    return v;
  };
  const merge = (cond, yes, no, pos) => {
    if (yes.set || no.set) {
      if (!yes.set || !no.set) throw new CompileError('both choices must be sets', pos);
      return combineSets(yes, no, (x, y) => dd.choose(cond, x, y));
    }
    if (yes.text || no.text) {
      const size = Math.max(...[yes, no].map((v) => letters(v, 0, pos).items.length)), [x, y] = [yes, no].map((v) => letters(v, size, pos));
      return { text: true, items: x.items.map((c, i) => merge(cond, c, y.items[i], pos)) };
    }
    if (yes.items || no.items) {
      if (yes.items?.length !== no.items?.length) throw new CompileError('both choices must be lists of the same length', pos);
      return { items: yes.items.map((y, i) => merge(cond, y, no.items[i], pos)) };
    }
    if (wide && (isLong(yes) || isLong(no))) {
      const x = binary(yes), y = binary(no);
      if (x && y) return mux(cond, x, y, pos);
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
      case 'set': return setOf(node.items.map((n) => evaluate(n, env)), pos);
      case 'if': {
        const cond = truth(evaluate(node.cond, env), node.cond.pos ?? pos);
        if (cond === ONE) return evaluate(node.yes, env);
        if (cond === ZERO) return evaluate(node.no, env);
        return merge(cond, evaluate(node.yes, env), evaluate(node.no, env), pos);
      }
      case 'unary': return node.op === '-' ? work('-', pos, ZERO, evaluate(node.arg, env)) : operate('==', pos, truth(evaluate(node.arg, env), pos), ZERO);
      case 'index': {
        let target = evaluate(node.arg, env);
        const index = value(node.index);
        if (target.set) throw new CompileError('a set has no order; ask "x in s", or go through it with "for x in s { … }"', pos);
        if (isText(target)) target = letters(target, 0, pos);
        if (target.items) {
          const { items } = target;
          if (!items.length) throw new CompileError('this list is empty', pos);
          if (dd.isConstant(index)) {
            const k = known(index, 'the position', pos);
            return k >= 0 && k < items.length ? items[k] : poison(`position ${k} is outside a list of ${items.length}`, pos);
          }
          const inside = operate('&', pos, operate('>=', pos, index, ZERO), operate('<', pos, index, dd.constant(items.length)));
          const found = pick(items, index, pos);
          return found.items || found.set || found.digits ? found : dd.choose(inside, scalar(found, pos), poison(`this position can fall outside a list of ${items.length}`, pos));
        }
        if (target.bits && dd.isConstant(index)) {
          // Reading one bit of an input never needs the whole number.
          const k = known(index, 'the bit', pos);
          return target.bits[k] === undefined ? ZERO : useBit(target.bits[k]);
        }
        return work('bit', pos, target, index);
      }
      case 'call': {
        if (node.builtin) {
          const [a, b] = node.args.map((n) => evaluate(n, env));
          return b === undefined && node.name !== 'abs' ? summary(node.name, a, pos) : work(node.name, pos, a, b ?? ZERO);
        }
        const fn = find(env, node.name).get(node.name), local = child(fn.env);
        fn.params.forEach((p, i) => local.names.set(p, evaluate(node.args[i], env)));
        run(fn.body, local, ONE);
        return evaluate(fn.value, local);
      }
      case 'machine': return useMachine(node.program, node.args.map((n) => evaluate(n, env)), pos);
      case 'binary': {
        if (node.op === '&&' || node.op === '||') {
          const left = truth(evaluate(node.left, env), pos), stop = node.op === '&&' ? ZERO : ONE;
          if (left === stop) return stop;
          const right = truth(evaluate(node.right, env), pos);
          return node.op === '&&' ? dd.choose(left, right, ZERO) : dd.choose(left, ONE, right);
        }
        const left = evaluate(node.left, env), right = evaluate(node.right, env);
        const special = structured(node.op, pos, left, right);
        if (special !== null) return special;
        // Two inputs can be compared bit by bit, without ever knowing the whole numbers.
        if (left.bits && right.bits && !left.letter && !right.letter && left.id === undefined && right.id === undefined && COMPARE[node.op]) return compareBits(node.op, left.bits, right.bits);
        return work(node.op, pos, left, right, node.left.pos ?? pos, node.right.pos ?? pos);
      }
    }
  };

  // What comes out: a list of slots, one for every output. A slot has one part, or
  // one for every character of a text. Each part can have a marble of its own.
  const label = (id, name) => dd.combine(`label:${name ?? ''}`, (x) => (x?.poison ? x : name ? `${name}=${x}` : String(x)), id, ZERO);
  const whole = (value, pos) => (value.text ? dd.combine('tidy', (x) => (bad(x) ? x : x.trimEnd() || '_'), value.items.map((c) => scalar(c, pos)).reduce((a, b) => dd.combine('append', (x, y) => (bad(x) ? x : bad(y) ? y : `${x}${y}`), a, b)), ZERO) : scalar(value, pos));
  const join = (slots, names, pos) => slots.map((s, i) => label(whole(s, pos), slots.length > 1 ? names[i] : null)).reduce((a, b) => dd.combine('join', (x, y) => (x?.poison ? x : y?.poison ? y : `${x} ${y}`), a, b));
  // If every output gives the same list of values, they are kept apart, so that
  // each can have a marble of its own.
  const shapes = outputLists(program), names = shapes[0].map((o) => o.name);
  const apart = shapes.every((s) => s.map((o) => o.name).join() === names.join() && s.length === names.length);
  let emit = (outputs, env) => {
    const slots = outputs.map(({ value }) => {
      const pos = value.pos ?? { line: 1, col: 1 }, v = evaluate(value, env);
      if (v.set) throw new CompileError('a set can not be an answer; give "len(s)", or "x in s" for each value', pos);
      return v.text || (wide && isLong(v)) ? v.text ? v : binary(v) : scalar(v, pos);
    });
    return apart ? slots : [join(slots, outputs.map((o) => o.name), outputs[0].value.pos)];
  };
  // An output inside a block ends the program for the inputs that reach it.
  let done = ZERO, result = (apart ? names : [null]).map(() => poison('the program can end here without an output', program.end));

  /** A value as an input of another machine: a mistake if it does not fit. */
  const fit = (value, { name, width, text }, used, pos) => {
    const fail = (m) => ({ poison: `line ${pos.line}, column ${pos.col}: ${m}` });
    // In a chain, whether a number fits may be known from running it as one machine.
    if (value.bits && (value.id === undefined || chain) && Boolean(value.letter) === Boolean(text) && (value.bits.length <= width || chain?.trusted)) return value;
    if (value.digits && !text) {
      const wrong = [...value.digits.slice(width), value.digits.at(-1)].reduce(either);
      return { digits: [...value.digits.slice(0, width).map((d) => dd.choose(wrong, dd.constant(fail(`a number does not fit "${name}" of "${used}", which has ${width} bit${width === 1 ? '' : 's'}`)), d)), ZERO] };
    }
    return dd.combine(`fit ${name}:${width}@${pos.line}:${pos.col}`, (v) => {
      if (bad(v)) return v;
      if (text ? ALPHABET.includes(upper(v)) && String(v).length === 1 : Number.isInteger(v) && v >= 0 && v < 2 ** width) return v;
      return fail(`${typeof v === 'string' ? `"${v}"` : v} does not fit "${name}" of "${used}", which ${text ? 'takes letters' : `goes from 0 to ${2 ** width - 1}`}`);
    }, scalar(value, pos), ZERO);
  };
  /** The answer of another machine: a value, or a list if it gives several. */
  const useMachine = (other, given, pos) => {
    const values = {};
    other.order.forEach((name, k) => {
      const group = other.groups.find((g) => g.name === name), find = (n) => other.inputs.find((i) => i.name === n);
      if (!group) { values[name] = fit(given[k], find(name), other.name, pos); return; }
      const { items } = group.text ? letters(given[k], group.items.length, pos) : given[k];
      if (items?.length !== group.items.length) throw new CompileError(`"${name}" of "${other.name}" needs a ${group.text ? `text of up to ${group.items.length} characters` : `list of ${group.items.length} numbers`}`, pos);
      values[name] = { text: group.text, items: items.map((v, i) => fit(v, find(group.items[i]), other.name, pos)) };
    });
    if (chain) return chained(other, Object.values(values).flatMap((v) => v.items ?? [v]), pos);
    const saved = { done, result, emit }, env = child(null);
    done = ZERO; result = null;
    emit = (outputs, env) => outputs.map((o) => evaluate(o.value, env));
    for (const [name, value] of Object.entries(values)) env.names.set(name, value);
    run(other.body, env, ONE);
    const early = result, last = other.outputs.length ? emit(other.outputs, env) : null, before = done;
    ({ done, result, emit } = saved);
    // Without an output at the end, some inputs may get no answer.
    const missing = () => poison(`"${other.name}" can end here without an output`, pos);
    const guarded = (v) => (before === ONE || v.set ? v : v.items ? { ...v, items: v.items.map(guarded) } : v.digits ? { digits: v.digits.map((d) => dd.choose(before, d, missing())) } : dd.choose(before, scalar(v, pos), missing()));
    const all = last ? last.map((v, i) => (early ? merge(before, early[i], v, pos) : v)) : early.map(guarded);
    return all.length === 1 ? all[0] : { items: all };
  };
  /** The same, but the other machine stays a machine of its own. Its answers are set on this one by hand. */
  const chained = (other, given, pos) => {
    const from = given.map((v) => {
      if (v.bits && v.name) return { input: v.name };
      const fixed = typeof v === 'number' && dd.isConstant(v) ? dd.value[v] : null, value = typeof fixed === 'string' ? ALPHABET.indexOf(upper(fixed)) : fixed;
      if (typeof value !== 'number') throw new NoChain(`line ${pos.line} gives "${other.name}" a value that is not simply an input or the answer of another machine`);
      return { value };
    });
    const key = JSON.stringify([other.name, from]), known = chain.steps.get(key);
    if (!known) throw new NextStep({ key, program: other, from });
    const all = known.outputs.map((name) => inputs[name]);
    return all.length === 1 ? all[0] : { items: all };
  };

  // `guard` says for which inputs the current statement really runs.
  const run = (body, env, reach) => {
    for (const s of body) {
      const guard = done === ZERO ? reach : dd.choose(done, ZERO, reach);
      if (guard === ZERO) return;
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
        names.set(s.name, { ...old, items: old.items.map((item, k) => {
          const here = dd.choose(guard, operate('==', s.pos, index, dd.constant(k)), ZERO);
          return here === ZERO ? item : merge(here, value, item, s.pos);
        }) });
      } else if (s.type === 'when') {
        const cond = truth(evaluate(s.cond, env), s.pos);
        const yes = dd.choose(guard, cond, ZERO), no = dd.choose(guard, dd.choose(cond, ZERO, ONE), ZERO);
        if (yes !== ZERO) run(s.yes, child(env), yes);
        if (no !== ZERO) run(s.no, child(env), no);
      } else if (s.type === 'output') {
        result = emit(s.outputs, env).map((v, i) => (result ? merge(guard, v, result[i], s.pos) : v));
        done = dd.choose(guard, ONE, done);
      } else if (s.type === 'while') {
        let going = guard;
        for (let turn = 0; ; turn++) {
          if (done !== ZERO) going = dd.choose(done, ZERO, going);
          going = dd.choose(going, truth(evaluate(s.cond, env), s.pos), ZERO);
          const stuck = dd.find(going, (v) => v === 1);
          // If only a mistake is left, one more turn carries it into the results.
          if (going !== ZERO) run(s.body, child(env), going);
          if (!stuck) break;
          if (turn === MAX_TURNS) throw new CompileError(`this loop is still going after ${MAX_TURNS} turns when ${describePath(program, variables, order, stuck)}`, s.pos);
          if (++steps > MAX_STEPS) throw new CompileError('the program runs for too many steps', s.pos);
        }
      } else if (s.type === 'each') {
        const list = evaluate(s.list, env);
        const each = list.set ? [...list.set.values()].sort((a, b) => (a.value < b.value ? -1 : 1)).map((e) => [dd.constant(e.value), e.has])
          : itemsOf(list, s.pos, 'this goes through a list, a set or a text; count with "for i in 0 to 7 { … }"').map((item) => [item, ONE]);
        for (const [item, has] of each) {
          if (++steps > MAX_STEPS) throw new CompileError('the program runs for too many steps', s.pos);
          const inner = child(env), here = dd.choose(has, guard, ZERO);
          inner.names.set(s.name, item);
          if (here !== ZERO) run(s.body, inner, here);
        }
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
    // The answer can be just what another machine says.
    if (chain && done === ZERO && program.outputs.length) chain.last = program.outputs.map((o) => evaluate(o.value, env)).flatMap((v) => v.items ?? [v]).map((v) => (v.bits && v.name) || null);
    const last = program.outputs.length ? emit(program.outputs, env) : result;
    const slots = last.map((v, i) => (done === ZERO ? v : merge(done, result[i], v, program.end)));
    const parts = slots.flatMap((s, slot) => (s.text ? s.items.map((c) => scalar(c, program.end)) : [s])), own = apart ? names : [null];
    const slotOf = slots.flatMap((s, slot) => (s.text ? s.items.map(() => slot) : [slot]));
    // All values together may be too much for one marble.
    let root = null;
    if (!slots.some((s) => s.digits)) try { root = join(slots, own, program.end); } catch (error) { if (!(error instanceof TooBig) || parts.length === 1) throw error; }
    return { dd, root, parts, order, slotOf, slots: slots.map((s, i) => ({ name: slots.length > 1 ? own[i] ?? null : null, text: Boolean(s.text) })) };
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
    if (result.dd) result.size = [result.root ?? result.parts].flat().flatMap((p) => p.digits ?? p).reduce((sum, id) => sum + result.dd.size(id), 0);
    if (result.dd && (!best || result.size < best.size)) best = result;
    if (best && best.dd.level.length < 20_000) break;
  }
  /** The first mistake that some input runs into, and which input. */
  const mistakeIn = ({ dd, root, parts }) => {
    let mistake;
    for (const id of root === null ? parts.flatMap((p) => p.digits ?? p) : [root]) {
      const path = dd.find(id, (v) => { mistake = v?.poison && v; return Boolean(mistake); });
      if (path) return { mistake, path };
    }
    return null;
  };
  // Then with long numbers as binary digits, in orders that keep the digits that
  // are added up close together. The last try takes a lot of memory. A number can
  // also be too long for anything but digits.
  let wrong = best && mistakeIn(best);
  if (!best || wrong?.mistake.long) for (const [candidate, limit] of [...[by((v) => v.bit), by((v) => -v.bit), natural].map((o) => [o, 1_500_000]), [by((v) => v.bit), 5_000_000]]) {
    if (best && limit > 1_500_000) break;
    const result = execute(program, variables, candidate, limit, true);
    if (result.dd) { best = result; wrong = mistakeIn(best); break; }
  }
  if (!best) {
    throw new TooLarge('this program keeps too many different values at once. Reading a number one bit at a time, as in "for i in 7 downto 0 { … n[i] … }", keeps machines small');
  }
  if (wrong) throw new CompileError(`${wrong.mistake.poison} when ${describePath(program, variables, best.order, wrong.path)}`);
  return { variables, ...best };
}

/** The program once more, with the bits tested in this order and long numbers as binary digits. Null if that is too much. */
export function analyzeIn(program, order, limit = 400_000) {
  const variables = bitVariables(program), result = execute(program, variables, order, limit, true);
  return result.dd ? { variables, ...result } : null;
}

/**
 * The whole answer, from the value of every part. `slots` are the outputs of the
 * program, and slotOf[part] says which of them a part belongs to.
 */
export function format(slots, slotOf, values) {
  return slots.map(({ name, text }, slot) => {
    const own = values.filter((_, part) => slotOf[part] === slot), value = text ? own.join('').trimEnd() || '_' : String(own[0]);
    return name ? `${name}=${value}` : value;
  }).join(' ');
}

/** bits[v] is the value of variable v. */
export function answer({ dd, root, parts, slots, slotOf, order }, bits) {
  const at = (id) => { while (!dd.isConstant(id)) id = bits[order[dd.level[id]]] ? dd.high[id] : dd.low[id]; return dd.value[id]; };
  const number = ({ digits }) => total(digits.map(at), digits.map((_, k) => (k === digits.length - 1 ? -(2 ** k) : 2 ** k)));
  return root !== null ? at(root) : format(slots, slotOf, parts.map((p) => (p.digits ? number(p) : at(p))));
}

export const inputValue = (variables, name, bits) => { const on = variables.filter((v, i) => v.input === name && bits[i]); return total(on.map(() => 1), on.map((v) => v.weight)); };
/** The text in an input, without the blanks at the end. */
export const inputText = ({ items }, variables, bits) => items.map((name) => ALPHABET[inputValue(variables, name, bits)]).join('').trimEnd();
/** The bits that spell a text, as a value for every input. Unknown characters become blanks. */
export const spell = ({ items }, text) => Object.fromEntries(items.map((name, i) => [name, Math.max(0, ALPHABET.indexOf(text[i]?.toUpperCase() ?? ' '))]));
export const describeInput = (program, variables, bits) => [
  ...program.inputs.filter((i) => !i.group).map(({ name }) => `${name}=${inputValue(variables, name, bits)}`),
  ...program.groups.map((g) => `${g.name}=${g.text ? `"${inputText(g, variables, bits)}"` : `[${g.items.map((i) => inputValue(variables, i, bits)).join(', ')}]`}`),
].join(', ');

/** The inputs along one path of a diagram. Bits the path skips are 0. */
function describePath(program, variables, order, path) {
  const bits = new Array(variables.length).fill(0);
  for (const [level, bit] of path) bits[order[level]] = bit;
  return describeInput(program, variables, bits);
}
