// Machines that write down their answer while the marble is still falling.
//
// Without memory, a marble has to carry the whole answer down to its bin, so the
// machine needs a track for everything the answer could still turn out to be. A
// written bit can be forgotten. An adder then only has to know the carry, and is
// three or four tracks wide however long the numbers are.
//
// A bit is written by the layer the marble is in: a marble in front tips the rod
// between the layers one way, and one at the back the other way. So nothing has to be
// reset before the next marble. See `writers` in layout.js for the part itself.
import { TooBig, analyzeIn, format } from './symbolic.js';
import { total } from './lang.js';
import { arrange, rng } from './diagram.js';

/** What is still to be worked out, one diagram for each bit not written yet, then one for the bin. */
export class States {
  constructor(dd, order) { this.dd = dd; this.order = order; this.at = new Map(order.map((v, level) => [v, level])); this.list = []; this.ids = new Map(); this.memo = new Map(); this.ranks = new Map(); }

  /** `parts` maps the number of a written bit to its diagram; -1 is the bin. */
  id(parts) {
    const key = parts.map(([j, f]) => `${j}:${f}`).join();
    let id = this.ids.get(key);
    if (id === undefined) { if (this.list.length > 200_000) throw new TooBig(); id = this.list.length; this.list.push(parts); this.ids.set(key, id); }
    return id;
  }

  /** What is left once an input bit is known. */
  cut(id, variable, bit) {
    const key = (id * 2 + bit) * 1024 + variable;
    let r = this.memo.get(key);
    if (r === undefined) { r = this.id(this.list[id].map(([j, f]) => [j, this.dd.restrict(f, this.at.get(variable), bit)])); this.memo.set(key, r); }
    return r;
  }

  /** The value of bit j, or undefined if it still depends on something. */
  known(id, j) { const f = this.list[id].find((p) => p[0] === j)?.[1]; return f !== undefined && this.dd.isConstant(f) ? this.dd.value[f] : undefined; }
  forget(id, j) { return this.id(this.list[id].filter((p) => p[0] !== j)); }
  /** All bits that are known in every one of these states. */
  ready(set) { return this.list[set[0]].map((p) => p[0]).filter((j) => j >= 0 && set.every((s) => this.known(s, j) !== undefined)); }
  /** Where a state belongs in its row: by the answer it leads to if all other bits are 0. */
  rank(id) {
    let r = this.ranks.get(id);
    if (r === undefined) {
      const { dd } = this;
      r = this.list[id].map(([, f]) => { while (!dd.isConstant(f)) f = dd.low[f]; return String(dd.value[f]); }).reverse().join();
      this.ranks.set(id, r);
    }
    return r;
  }
  value(id) { const f = this.list[id].find((p) => p[0] === -1)?.[1]; return f === undefined ? undefined : this.dd.value[f]; }
}

/** Heights in mm of the pieces of a station, for estimates. */
const TALL = { depth: 45, side: 23, write: 35, column: 19.8 };
/** A rod with more paddles than this gets too heavy for a glass marble to tip. */
const MAX_PADDLES = 10;
const distinct = (list) => [...new Set(list)];

/**
 * The best stations for one order of the bits. A station reads a bit with a depth
 * slider or none, writes a bit or none, and then reads one with a side slider or
 * none. Null if a row would be wider than `most`. With `apart` 1, a bit is
 * never written right below a depth slider, and with 2 there are no side sliders
 * either. That is taller, but tracks are less likely to get tangled.
 */
export function stationsFor(states, start, order, most = 24, apart = 0) {
  const memo = new Map();
  const key = (i, set) => `${i};${[...set].sort((a, b) => a - b).join()}`;
  const go = (i, set) => {
    const id = key(i, set);
    if (memo.has(id)) return memo.get(id);
    let best = null;
    const ready = states.ready(set), done = i === order.length && !ready.length;
    if (done) best = { cost: 0, wide: set.length, list: [] };
    const attempt = (a, write, b, next, position) => {
      if (next.length > most) return;
      const rest = go(position, next);
      if (!rest) return;
      const wide = Math.max(rest.wide, set.length * (b === null ? 1.1 : 1.8), next.length), cost = rest.cost + TALL.depth + (write === null ? 0 : TALL.write) + (b === null ? 0 : TALL.side) + 3 * next.length;
      if (!best || (cost + 60) * (wide + 1.2) < (best.cost + 60) * (best.wide + 1.2)) best = { cost, wide, list: [{ a, write, b }, ...rest.list] };
    };
    const thenSide = (a, write, set, position) => {
      attempt(a, write, null, set, position);
      if (apart < 2 && position < order.length) attempt(a, write, order[position], distinct(set.flatMap((s) => [0, 1].map((bit) => states.cut(s, order[position], bit)))), position + 1);
    };
    const light = set.length <= MAX_PADDLES;
    if (ready.length && light) thenSide(null, ready[0], distinct(set.map((s) => states.forget(s, ready[0]))), i);
    // Whatever is known gets written soon, or there would be too many ways to put it off.
    if (i < order.length && ready.length < 2) {
      const v = order[i], pairs = set.map((s) => [states.cut(s, v, 0), states.cut(s, v, 1)]), all = distinct(pairs.flat());
      if (all.length <= 2 * most) {
        thenSide(v, null, all, i + 1);
        // The layer says what is written, so if both values write the same they must lead to the same place.
        if (light && !apart) for (const j of states.ready(all).slice(0, 2)) if (pairs.every(([p, q]) => p === q || states.known(p, j) !== states.known(q, j))) thenSide(v, j, distinct(all.map((s) => states.forget(s, j))), i + 1);
      }
    }
    memo.set(id, best);
    return best;
  };
  return go(0, distinct(start));
}

/** The bits of every output that is a number, and the rest of the answer joined into one diagram for the bin. */
function pieces({ dd, parts }) {
  const digits = [], rest = [], fs = [];
  parts.forEach((p, part) => {
    let own = p.digits;
    if (!own) {
      const values = [...dd.nodes(p)].filter((x) => dd.isConstant(x)).map((x) => dd.value[x]);
      if (!values.every(Number.isSafeInteger)) { rest.push(part); return; }
      const low = values.reduce((a, b) => Math.min(a, b)), high = values.reduce((a, b) => Math.max(a, b));
      let count = 1;
      while (2 ** count <= high || 2 ** (count - 1) < -low) count++;
      own = Array.from({ length: count + (low < 0 && 2 ** (count - 1) <= high ? 1 : 0) }, (_, k) => dd.map(p, `digit ${k}`, (v) => ((Math.floor(v / 2 ** k) % 2) + 2) % 2));
      if (low >= 0) own.push(dd.constant(0));
    }
    own.forEach((f, k) => {
      // A bit that is always 0 needs no rod. The last one is the sign.
      if (dd.isConstant(f) && dd.value[f] === 0) return;
      fs.push([digits.length, f]);
      digits.push({ part, bit: k, sign: k === own.length - 1 });
    });
  });
  if (rest.length) {
    const labels = rest.map((part) => dd.map(parts[part], 'text', (v) => JSON.stringify([v])));
    const root = labels.reduce((a, b) => dd.combine('both', (x, y) => JSON.stringify([...JSON.parse(x), ...JSON.parse(y)]), a, b));
    if (dd.leaves(root) > 24) return null;
    fs.push([-1, root]);
  }
  return digits.length ? { digits, rest, fs } : null;
}

/** The tracks for a list of stations. Null if they are too wide, or a rod would need too many paddles. */
function lineUp({ dd, start, order, states, list }, options) {
  const diagram = arrange({ dd, roots: start, order: states.order, states, list }, order, list.map((s) => (s.b === null ? 1 : 2)), { flaps: false, ...options });
  return diagram?.stations.every((s) => s.write === null || s.nodes.length <= MAX_PADDLES) ? diagram : null;
}

/** Keep every row in order, even if switches could sit closer together in another one. */
const sorted = (states) => ({ rank: (s) => states.rank(s), crowd: 0 });

const swaps = (order) => order.flatMap((_, from) => order.map((_, to) => { const o = [...order]; o.splice(to, 0, o.splice(from, 1)[0]); return o; }));

/**
 * The best machine with memory for a program, or null if there is none. `measure`
 * gives the size of a diagram, or Infinity if it is over the limit it is given.
 */
export function withMemory(program, { variables, order: found, lanes }, measure) {
  const natural = variables.map((_, i) => i), up = [...natural].sort((a, b) => variables[a].bit - variables[b].bit || a - b), n = natural.length;
  const drafts = [], tried = new Set(), most = lanes ?? 40;
  const attempt = (given, order) => {
    if (tried.has(order.join())) return null;
    tried.add(order.join());
    try {
      const states = new States(given.dd, given.order), start = [states.id(given.fs)];
      let first = null;
      for (const apart of [0, 1, 2]) {
        const best = stationsFor(states, start, order, most, apart);
        if (!best) continue;
        // How wide it really gets only shows once the tracks are untangled.
        const draft = { ...given, states, start, order, list: best.list }, rough = lineUp(draft, { effort: 0, ...sorted(states) });
        if (!rough) continue;
        const wide = Math.max(...rough.stations.map((s) => s.room + (s.b === null ? 1 : 2)));
        draft.cost = (best.cost + 60) * (wide + 1.2);
        drafts.push(draft);
        if (!first || draft.cost < first.cost) first = draft;
      }
      return first;
    } catch (error) { if (!(error instanceof TooBig)) throw error; return null; }
  };
  for (const order of [found, up, natural, [...up].reverse(), [...natural].reverse()]) {
    if (tried.has(order.join())) continue;
    const analysis = analyzeIn(program, order);
    let own = null;
    try { own = analysis && pieces(analysis); } catch (error) { if (!(error instanceof TooBig)) throw error; }
    if (own) attempt({ ...own, dd: analysis.dd, order }, order);
  }
  if (!drafts.length) return null;
  const top = (count) => { drafts.sort((a, b) => a.cost - b.cost); return drafts.slice(0, count); };
  // With few bits, moving single bits often helps.
  if (n <= 16) for (let [current] = top(1), budget = 300, better = true; better && budget > 0;) {
    better = false;
    const { digits, rest, fs, dd } = current, base = current.states.order;
    for (const order of swaps(current.order)) {
      if (!budget--) break;
      const next = attempt({ digits, rest, fs, dd, order: base }, order);
      if (next && next.cost < current.cost) { current = next; better = true; break; }
    }
  }
  let best = null;
  for (const d of top(n > 24 ? 2 : 5)) {
    const random = rng(4);
    for (let i = 0; i < (n > 24 ? 4 : 12); i++) {
      const diagram = lineUp(d, { random: i > 2 ? random : null, ...(i % 3 === 1 ? {} : sorted(d.states)), ...(i % 3 === 2 ? { crowd: 20 } : {}) });
      if (!diagram) continue;
      const size = measure(diagram, best?.size);
      if (size < (best?.size ?? Infinity)) best = { ...diagram, tried: drafts.length, bins: diagram.bins.map((v) => v ?? '[]'), memory: { digits: d.digits, rest: d.rest }, size };
    }
  }
  return best;
}

/** The whole answer, from the written bits and the bin the marble landed in. */
export function recall({ digits, rest }, bits, bin, { slots, slotOf }) {
  if (bits.includes(null)) return null;
  const left = JSON.parse(bin);
  return format(slots, slotOf, slotOf.map((_, part) => {
    if (rest.includes(part)) return left[rest.indexOf(part)];
    const own = digits.flatMap((d, i) => (d.part === part ? [i] : []));
    return total(own.map((i) => bits[i]), own.map((i) => (digits[i].sign ? -1 : 1) * 2 ** digits[i].bit));
  }));
}

/** What is engraved on a rod: the name of the bit, and what it is worth when it is set. */
export function bitName({ part, bit, sign }, { slots, slotOf }) {
  const worth = 2 ** bit;
  return { name: `${(slots[slotOf[part]].name ?? 'bit').slice(0, 4)} ${bit}`, worth: `${sign ? '-' : '+'}${worth < 1e5 ? worth : `2^${bit}`}` };
}
