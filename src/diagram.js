// Turns a program's decision diagram into stations of four-way switches.
//
// The machine has a front layer and a back layer of tracks. A station reads one
// or two input bits. The first sends the marble forward or backward, into one
// of the two layers. The second, if there is one, sends it left or right. So a
// marble leaves a station by one of four exits.
//
// Forward and backward can be done in two ways. A slider full of chutes can
// treat every node differently, but most nodes need two chutes side by side. A
// rod with flaps needs only one place per node, but all its flaps turn the same
// way, so a 0 must go to the same layer everywhere. Each station uses whichever
// is expected to make the smaller machine.
//
// Tracks in different layers may cross freely; tracks in the same layer may
// not. Below a station, the front tracks want the next nodes in one order and
// the back tracks in another. The next row of nodes is the shortest sequence
// that contains both orders, so a node is only duplicated when even two layers
// cannot untangle it.
//
// The order of the bits, how they are paired and which way each value goes all
// change the size, so the compiler searches.

import { TooBig } from './symbolic.js';

/** Columns in a normal machine, and in a huge one that is only tried if nothing else fits. */
export const MAX_LANES = 64, HUGE_LANES = 512;
export const FRONT = 0, BACK = 1;
/** Flaps and more layers of answers are only used if they make the machine at least this much smaller. */
const WORTH = 0.9;
/** The most bits that may fan the marble out to more layers of answers: 0 is two layers, 2 is eight. */
const MAX_FAN = 2;
/** Trying every node of a row the other way round takes too long in rows with more than this. */
const LONG_ROW = 140;
export const maxAnswers = (lanes = MAX_LANES) => (2 << MAX_FAN) * lanes;
/** With this many answers, one shared row of bins is unlikely to win, so it is tried last. */
const MANY = 24;

/** Shortest sequence that contains both `a` and `b` as subsequences. If it can go either way, the one with the lower `rank` goes first. */
export function mergeOrders(a, b, rank = null) {
  const n = a.length, m = b.length, w = m + 1, best = new Int32Array((n + 1) * w);
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      best[i * w + j] = i === n ? m - j : j === m ? n - i
        : a[i] === b[j] ? 1 + best[(i + 1) * w + j + 1] : 1 + Math.min(best[(i + 1) * w + j], best[i * w + j + 1]);
    }
  }
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { out.push(a[i]); i++; j++; continue; }
    const da = i < n ? best[(i + 1) * w + j] : Infinity, db = j < m ? best[i * w + j + 1] : Infinity;
    // On a tie, keep both sequences moving at the same pace.
    if (da < db || (da === db && (rank && i < n && j < m ? rank(a[i]) < rank(b[j]) : i * m <= j * n))) out.push(a[i++]); else out.push(b[j++]);
  }
  return out;
}

/** The length of mergeOrders(a, b), without building it. */
let line = new Int32Array(256);
export function mergedLength(a, b) {
  const m = b.length;
  if (line.length <= m) line = new Int32Array(2 * m + 2);
  for (let j = 0; j <= m; j++) line[j] = 0; // longest common subsequence so far
  for (let i = 0; i < a.length; i++) {
    let corner = 0;
    const x = a[i];
    for (let j = 1; j <= m; j++) {
      const up = line[j];
      line[j] = x === b[j - 1] ? corner + 1 : up > line[j - 1] ? up : line[j - 1];
      corner = up;
    }
  }
  return a.length + m - line[m];
}

const pushNew = (list, x) => { if (list.at(-1) !== x) list.push(x); };

/** Which kind of cell a node shows for bit 0 and bit 1: to the front or back. */
const SPLIT = [[FRONT, BACK], [BACK, FRONT]], PLAIN = [[FRONT, FRONT], [BACK, BACK]];

/**
 * Arrange a machine for one order of the bits. `sizes` says how many bits each
 * station reads. `effort` 0 is a quick draft. With `random`, near-ties are
 * settled by chance, which gives different arrangements to choose from.
 * Returns null if it would be too wide.
 */
export function arrange({ dd, roots, order: base, lanes: most = MAX_LANES, states = null, list = null }, order, sizes, { effort = 1, random = null, flaps = true, crowd = 20, fan = null, flips = null, rank = null } = {}) {
  const stations = [];
  let row = [...roots], k = 0, lanes = null;
  for (let [level, size] of sizes.entries()) {
    // With answers on several layers, the last tracks are never joined again.
    const last = fan !== null && level === sizes.length - 1;
    let a = order[k], b = size === 2 ? order[k + 1] : null, write = null;
    k += size;
    // A machine with memory comes with its stations. They may read nothing and only write.
    if (list) { ({ a, b, write } = list[level]); size = b === null ? 1 : 2; }
    const cut = states ? (f, v, bit) => states.cut(f, v, bit) : (f, v, bit) => dd.restrict(f, base.indexOf(v), bit);
    const parts = row.map((f) => {
      const zero = a === null ? f : cut(f, a, 0), one = a === null ? f : cut(f, a, 1);
      if (write === null) return { zero, one, options: zero === one ? PLAIN : SPLIT };
      const cells = [zero, one].map((s) => (states.known(s, write) ? FRONT : BACK));
      return { zero: states.forget(zero, write), one: states.forget(one, write), options: [cells, cells.map((c) => 1 - c)] };
    });
    const exits = new Map();
    const leave = (f, flip) => {
      const key = f * 2 + flip;
      if (!exits.has(key)) {
        if (b === null) exits.set(key, [f]);
        else { const zero = cut(f, b, 0), one = cut(f, b, 1); exits.set(key, zero === one ? [zero] : flip ? [one, zero] : [zero, one]); }
      }
      return exits.get(key);
    };
    const orders = (choice, flip) => {
      const out = [[], []];
      parts.forEach((p, i) => {
        const cells = p.options[choice[i]];
        for (const layer of [FRONT, BACK]) {
          if (cells[0] !== layer && cells[1] !== layer) continue;
          for (const f of leave(cells[0] === layer ? p.zero : p.one, flip)) pushNew(out[layer], f);
        }
      });
      return out;
    };
    // The room a row takes. Forks need two places. With a slider, neighbours
    // can sit close only if one of its chutes can serve both.
    const roomOf = (choice, rod) => {
      let room = 0;
      for (let i = 1; i < row.length; i++) room += size === 2 || (!rod && a !== null && parts[i - 1].options[choice[i - 1]][1] !== parts[i].options[choice[i]][0]) ? 2 : 1;
      return room;
    };
    const span = ([a, b]) => (last ? Math.max(a.length, b.length) + 0.1 * Math.min(a.length, b.length) : mergedLength(a, b));
    const cost = (choice, flip, rod) => span(orders(choice, flip)) * 100 + Math.max(0, roomOf(choice, rod) - 4) * crowd + (rod ? 15 : 0) + (random ? random() * 130 : 0);
    // On a rod, a node that splits has no choice: `turn` 1 sends every 0 to the back.
    // Which layer writes a 1 can be chosen for every rod, but only for all marbles at once.
    const ways = write === null ? [{ rod: false }] : [{ rod: false, turn: 0 }, { rod: false, turn: 1 }];
    if (flaps && write === null && parts.some((p) => p.options === SPLIT)) ways.push({ rod: true, turn: 0 }, { rod: true, turn: 1 });
    let best = { cost: Infinity };
    for (const { rod, turn } of ways) for (const flip of size === 2 ? (flips?.[level] ?? null) !== null ? [flips[level]] : [0, 1] : [0]) {
      const free = (i) => write === null && (!rod || parts[i].options === PLAIN);
      for (const start of rank ? [row.map(() => 0), row.map((_, i) => i % 2)] : effort ? [row.map((_, i) => i % 2), row.map(() => 0)] : [row.map((_, i) => i % 2)]) {
        const choice = start.map((c, i) => (free(i) ? c : turn));
        let now = cost(choice, flip, rod);
        for (let pass = 0, improved = true; improved && pass < (row.length > LONG_ROW ? 0 : effort ? 4 : 1); pass++) {
          improved = false;
          for (let i = 0; i < row.length; i++) {
            for (const span of effort ? [1, 2] : [1]) {
              if (i + span > row.length || !free(i) || !free(i + span - 1)) continue;
              for (let j = i; j < i + span; j++) choice[j] ^= 1;
              const c = cost(choice, flip, rod);
              if (c < now) { now = c; improved = true; } else for (let j = i; j < i + span; j++) choice[j] ^= 1;
            }
          }
        }
        if (now < best.cost) best = { cost: now, choice: [...choice], flip, rod, turn };
      }
    }
    const { choice, flip } = best, seqs = orders(choice, flip), next = last ? [] : mergeOrders(...seqs, rank);
    if (Math.max(next.length, ...(last ? seqs.map((s) => s.length) : [])) > most) return null;
    // Where each layer's sequence sits inside the merged one.
    const places = seqs.map((s) => { if (last) return s.map((_, i) => i); let at = -1; return s.map((f) => { at = next.indexOf(f, at + 1); return at; }); });
    const used = [-1, -1];
    const nodes = parts.map((p, i) => {
      const cells = p.options[choice[i]], exit = [null, null];
      for (const layer of [FRONT, BACK]) {
        if (cells[0] !== layer && cells[1] !== layer) continue;
        exit[layer] = leave(cells[0] === layer ? p.zero : p.one, flip).map((f) => {
          if (used[layer] < 0 || seqs[layer][used[layer]] !== f) used[layer]++;
          return places[layer][used[layer]];
        });
      }
      return { fn: row[i], cells, exit };
    });
    if (flips && nodes.some((n) => n.exit.some((e) => e?.length === 2))) flips[level] = flip;
    stations.push({ a, b, ...(list && { write, inverse: best.turn === 1 }), rod: best.rod, flip: Boolean(flip), room: roomOf(choice, best.rod), nodes });
    row = next;
    if (last) lanes = seqs;
  }
  const rows = [...stations.map((s) => s.nodes.length), lanes ? Math.max(...lanes.map((l) => l.length)) : row.length];
  return { order, sizes, stations, bins: row.map((f) => (states ? states.value(f) : dd.value[f])), ...(lanes && fanOut({ dd, order: base }, lanes, order.slice(k), fan)), width: Math.max(...rows), nodes: rows.reduce((x, y) => x + y, 0) };
}

/**
 * Arrange marbles on several decks, each a machine with two layers of its own.
 * `split` lists the marbles on every deck. The decks share all sliders, so they
 * read the same bits at the same height, and wedges must point the same way.
 */
function arrangeDecks(analysis, split, order, sizes, options) {
  if (split.length === 1) return arrange(analysis, order, sizes, options);
  const flips = sizes.map(() => null), decks = [];
  for (const marbles of split) {
    const d = arrange({ ...analysis, roots: marbles.map((m) => analysis.roots[m]) }, order, sizes, { ...options, flaps: false, fan: null, flips });
    if (!d) return null;
    decks.push(d);
  }
  const most = (of) => Math.max(...decks.map(of));
  return {
    order, sizes, decks, width: most((d) => d.width), nodes: decks.reduce((sum, d) => sum + d.nodes, 0),
    // The widest of every row, for the estimates.
    stations: sizes.map((_, k) => ({ a: decks[0].stations[k].a, b: decks[0].stations[k].b, rod: false, room: most((d) => d.stations[k].room), nodes: { length: most((d) => d.stations[k].nodes.length) } })),
    bins: { length: most((d) => d.bins.length) },
  };
}

/**
 * Answers on several layers. Below the last station, each layer keeps its own
 * tracks. Every bit left over moves the marble outwards, away from the middle of
 * the machine, or not. So one bit makes four layers of answers and two make eight.
 * Layers count from front to back: 0 and 1 are the front and back tracks, and
 * the ones in front of those are negative.
 */
function fanOut({ dd, order: base }, lanes, variables, fan) {
  let groups = lanes.map((fns, side) => ({ side, layer: side, fns }));
  const stages = variables.map((a, i) => {
    const shift = 2 ** (fan - 1 - i), cut = (f, bit) => dd.restrict(f, base.indexOf(a), bit), next = [];
    const cells = groups.map(({ side, layer, fns }) => {
      if (fns.every((f) => f === null)) return null;
      const out = layer + (side ? shift : -shift), stay = [], move = [];
      // Neighbours share a chute, so take turns in which value stays.
      let turn = 0;
      const list = fns.map((f) => {
        if (f === null) { stay.push(null); move.push(null); return []; }
        const zero = cut(f, 0), one = cut(f, 1), split = zero !== one, cell = split ? [turn, 1 - turn] : [turn, turn];
        if (split) turn = 1 - turn;
        const at = (way) => (cell[0] === way ? zero : cell[1] === way ? one : null);
        stay.push(at(0)); move.push(at(1));
        return cell;
      });
      next.push({ side, layer, fns: stay }, { side, layer: out, fns: move });
      return { side, layer, out, list };
    }).filter(Boolean);
    groups = next;
    return { variable: a, shift, cells };
  });
  return { fan: { stages, lanes, trays: groups.filter((g) => g.fns.some((f) => f !== null)).map((g) => ({ ...g, fns: g.fns.map((f) => (f === null ? null : dd.value[f])) })).sort((p, q) => p.layer - q.layer) } };
}

/** The number of distinct subfunctions per level, on the widest deck: a quick guide to the width. */
function quickCost({ dd, roots, order: base, lanes: most = MAX_LANES }, order, split = [roots.map((_, i) => i)]) {
  let sets = split.map((marbles) => marbles.map((m) => roots[m])), widest = 1, total = 1;
  for (const v of order) {
    const target = base.indexOf(v);
    sets = sets.map((set) => { const next = new Set(); for (const f of set) { next.add(dd.restrict(f, target, 0)); next.add(dd.restrict(f, target, 1)); } return [...next]; });
    const size = Math.max(...sets.map((s) => s.length));
    if (size > most) return Infinity;
    widest = Math.max(widest, size); total += size;
  }
  return widest * 1000 + total;
}

/** The same kind of guide for a machine with 2 << fan layers of answers. */
function fanCost({ dd, roots, order: base, lanes: most = MAX_LANES }, order, fan) {
  const lanes = order.length - fan - 1; // the level after the last station
  let set = [...roots], widest = 1, total = 1;
  for (let i = 0; i <= lanes; i++) {
    const target = base.indexOf(order[i]), next = new Set();
    for (const f of set) { next.add(dd.restrict(f, target, 0)); next.add(dd.restrict(f, target, 1)); }
    const share = i >= lanes - 1 ? next.size / 2 : next.size;
    if (share > most) return Infinity;
    set = [...next]; widest = Math.max(widest, share); total += share;
  }
  return widest * 1000 + total;
}

/** The orders that suit most programs: as written, and bit by bit from either end. */
function commonOrders({ variables, order: found }) {
  const natural = variables.map((_, i) => i), interleaved = [...natural].sort((a, b) => variables[b].bit - variables[a].bit || a - b);
  return { natural, starts: [natural, found, interleaved, [...interleaved].reverse(), [...natural].reverse()] };
}

/** `m` bits in stations of two, with a single one at the start or end if it is odd or `first`. */
const inPairs = (m, first) => { const s = first ? [1] : []; let left = m - s.length; for (; left >= 2; left -= 2) s.push(2); if (left) s.push(1); return s; };

/** Room for the parts of a machine in mm, for a 16 mm marble. Close enough to compare. */
const ROOM = { column: 19.8, deck: 38.4, stair: 27.6 };
const across = (s, count) => (s.b === null ? 1.15 : 2.1) * count;
const down = (stations, counts) => stations.reduce((sum, s, k) => sum + (s.b === null ? 45 : 68) + 3 * counts[k + 1], 45);

/**
 * A rough idea of the size of a machine, without laying anything out. `score`
 * turns width, height and depth into a number to make small. Gives the best way
 * to spread the marbles for every number of decks that seems to fit.
 */
export function guess(given, score, maxDecks = 1) {
  const n = given.variables.length, { starts } = commonOrders(given), analysis = { ...given }, count = given.roots.length;
  const best = new Map();
  const attempt = (m, order, sizes) => { try { return arrange({ ...analysis, roots: [analysis.roots[m]] }, order, sizes, { effort: 0, flaps: false }); } catch (error) { if (!(error instanceof TooBig)) throw error; Object.assign(analysis, given.dd.copy(given.roots)); return null; } };
  for (const order of starts) for (const first of [false, true]) {
    if (first && n < 3) continue;
    // Marbles share nothing, so their widths simply add up.
    const sizes = inPairs(n, first), alone = [];
    for (let m = 0; m < count; m++) { const d = attempt(m, order, sizes); if (!d) break; alone.push(d); }
    if (alone.length < count) continue;
    const { stations } = alone[0], rows = alone.map((d) => [...d.stations.map((s) => s.nodes.length), d.bins.length]);
    for (let decks = 1; decks <= Math.min(count, maxDecks); decks++) {
      const split = spread(rows.map((r) => Math.max(...r)), decks);
      const counts = rows[0].map((_, k) => Math.max(...split.map((marbles) => marbles.reduce((sum, m) => sum + rows[m][k], 0))));
      if (Math.max(...counts) > (given.lanes ?? MAX_LANES)) continue;
      const wide = Math.max(counts.at(-1), ...stations.map((s, k) => across(s, counts[k])));
      const size = score((wide + 1) * ROOM.column, down(stations, counts) + ROOM.stair * (decks - 1), decks * ROOM.deck);
      if (size < (best.get(decks)?.size ?? Infinity)) best.set(decks, { size, split });
    }
  }
  return [...best.values()];
}

/** Cut a row of weights into `count` runs, so that the heaviest is as light as possible. */
export function spread(weights, count) {
  const n = weights.length, total = [0];
  for (const w of weights) total.push(total.at(-1) + w);
  let row = total.map((t) => ({ cost: t, cuts: [] }));
  for (let c = 2; c <= count; c++) {
    const last = row;
    row = total.map((t, i) => {
      let best = { cost: Infinity };
      for (let j = c - 1; j < i; j++) { const cost = Math.max(last[j].cost, t - total[j]); if (cost < best.cost) best = { cost, cuts: [...(last[j].cuts ?? []), j] }; }
      return best;
    });
  }
  const edges = [0, ...row[n].cuts, n];
  return edges.slice(1).map((end, i) => Array.from({ length: end - edges[i] }, (_, k) => edges[i] + k));
}

/**
 * Find good machines for an analysed program. `measure` gives the size of an
 * arrangement in space, or Infinity if it is sure to be over the limit it is
 * given; the smallest wins. Returns null if nothing fits.
 */
export function plan(given, measure, { budget: share = 1, limit: ceiling = Infinity } = {}) {
  // Every try with hundreds of columns takes seconds, so there it has to be good enough.
  // For a fast machine, height counts far more than width.
  const huge = given.lanes > MAX_LANES, narrow = given.fast ? 0.1 : 1, some = (count) => Math.max(1, Math.round(count * share));
  // Every bit order tried leaves shapes behind. When they outgrow their limit,
  // start again from a clean copy. An order that is too much on its own is out.
  const analysis = { ...given, ...given.dd.copy(given.roots) }, split = given.split ?? [given.roots.map((_, i) => i)], stacked = split.length > 1;
  let failures = 0;
  const safely = (work, otherwise) => {
    for (let go = 0; go < 2 && failures < 6; go++) {
      try { return work(); } catch (error) {
        if (!(error instanceof TooBig)) throw error;
        Object.assign(analysis, given.dd.copy(given.roots));
        if (go) failures++;
      }
    }
    return otherwise;
  };
  const arrangeSafely = (...options) => safely(() => arrangeDecks(analysis, split, ...options), null);
  const { variables, order: found } = analysis, n = variables.length, natural = variables.map((_, i) => i);
  const interleaved = [...natural].sort((a, b) => variables[b].bit - variables[a].bit || a - b);
  const starts = [natural, found, interleaved, [...interleaved].reverse(), [...natural].reverse()];
  const seen = new Map();
  const quick = (o) => { const key = o.join(); if (!seen.has(key)) seen.set(key, { order: o, cost: safely(() => quickCost(analysis, o, split), Infinity) }); return seen.get(key).cost; };
  if (n <= 5) for (const o of permutations(natural)) quick(o);
  else {
    const random = rng(1), budget = some(n > 12 ? 1200 : 3000), all = [...starts];
    for (let r = 0; r < (n > 8 ? 4 : 12); r++) all.push(Array.from({ length: 16 }, () => shuffle([...natural], random)).sort((a, b) => quick(a) - quick(b))[0]);
    for (const start of all) {
      let current = start, now = quick(start);
      if (now === Infinity) continue;
      for (let improved = true; improved && seen.size < budget;) {
        improved = false;
        for (const next of moves(current)) {
          const c = quick(next);
          if (c < now) { current = next; now = c; improved = true; break; }
          if (seen.size >= budget) break;
        }
      }
    }
  }
  let tried = 0;
  const four = (sizes) => n < 2 || sizes.includes(2);
  // A rough guide to the area, from the number of nodes in each row.
  const rough = (order, sizes, flaps) => {
    tried++;
    const d = arrangeSafely(order, sizes, { effort: 0, flaps });
    if (!d) return Infinity;
    const rows = [...d.stations.map((s) => (flaps ? s.room + (s.b === null ? 1 : 2) : (s.b === null ? 1.15 : 2.1) * s.nodes.length)), d.bins.length];
    const height = d.stations.reduce((sum, s, k) => sum + (s.b === null ? 45 : 68) + (s.rod ? 4 : 0) + 3 * rows[k + 1], 45);
    return (Math.max(...rows) + 0.8) ** narrow * height;
  };
  const pairings = (first) => { const s = first ? [1] : []; let left = n - s.length; for (; left >= 2; left -= 2) s.push(2); if (left) s.push(1); return s; };
  const singles = n > 1 ? [2, ...Array(n - 2).fill(1)] : [1];
  const top = (list, count) => list.filter((x) => x.cost < Infinity).sort((x, y) => x.cost - y.cost).slice(0, count);
  const search = (flaps, limit = Infinity) => {
    let best = null;
    const random = rng(2);
    const attempt = (order, sizes, options) => {
      if (!four(sizes)) return;
      tried++;
      const diagram = arrangeSafely(order, sizes, { flaps, ...(huge ? { effort: 0 } : {}), ...options });
      if (!diagram) return;
      const size = measure(diagram, best?.size ?? limit);
      if (size < (best?.size ?? limit)) best = { size, diagram };
    };
    // Draft the most promising orders, improve the best drafts, build those.
    let pool = [...seen.values()].filter((x) => x.cost < Infinity).sort((x, y) => x.cost - y.cost).slice(0, some(n <= 5 ? 120 : 60))
      .flatMap(({ order }) => (n > 1 ? [pairings(false), pairings(true), singles] : [[1]]).filter(four).map((sizes) => ({ order, sizes, cost: rough(order, sizes, flaps) })));
    pool = top(pool, some(n <= 5 ? 80 : 20));
    if (n > 2) {
      const limit = tried + (share * (n > 10 ? 900 : 1500)) / (flaps ? 2 : 1);
      for (const start of pool.slice(0, 5)) {
        let current = start;
        const deadline = tried + (limit - tried) / 2;
        for (let stale = 0; stale < 120 && tried < deadline; stale++) {
          const order = [...current.order], sizes = [...current.sizes], move = random();
          if (move < 0.7) order.splice(Math.floor(random() * n), 0, order.splice(Math.floor(random() * n), 1)[0]);
          else {
            const i = Math.floor(random() * sizes.length);
            if (sizes[i] === 2) sizes.splice(i, 1, 1, 1); else if (sizes[i + 1] === 1) sizes.splice(i, 2, 2); else if (sizes[i + 1] === 2) sizes.splice(i, 2, 2, 1);
          }
          if (!four(sizes)) continue;
          const cost = rough(order, sizes, flaps);
          if (cost < current.cost) { current = { order, sizes, cost }; pool.push(current); stale = 0; }
        }
      }
    }
    for (const { order, sizes } of top(pool, some(n <= 5 ? 80 : 20))) attempt(order, sizes);
    if (best && !huge) for (let i = 0; i < some(30); i++) attempt(best.diagram.order, best.diagram.sizes, { random, flaps: flaps && i % 3 > 0, crowd: flaps && i % 3 === 2 ? 45 : 20 });
    return best;
  };
  const one = (limit = ceiling) => { const plain = search(false, limit), other = stacked || huge ? null : search(true, limit); return !plain || other?.size < plain.size * WORTH ? other : plain; };
  const many = !stacked && given.roots.reduce((sum, root) => sum + given.dd.leaves(root), 0) >= MANY;
  let best = many ? null : one();

  // Answers on more than one layer. Fewer layers are tried first.
  const searchFan = (fan) => {
    const m = n - fan, random = rng(3 + fan), costs = new Map();
    const cost = (o) => { const key = o.join(); if (!costs.has(key)) costs.set(key, { order: o, cost: safely(() => fanCost(analysis, o, fan), Infinity) }); return costs.get(key).cost; };
    if (n <= 5) for (const o of permutations(natural)) cost(o);
    else for (const [i, start] of [...(best ? [best.diagram.order] : []), ...starts, ...Array.from({ length: 4 }, () => shuffle([...natural], random))].entries()) {
      let current = start, now = cost(start), budget = (i + 1) * some(n > 12 ? 90 : 150);
      for (let improved = true; improved && costs.size < budget;) {
        improved = false;
        for (const next of moves(current)) {
          const c = cost(next);
          if (c < now) { current = next; now = c; improved = true; break; }
          if (costs.size >= budget) break;
        }
      }
    }
    tried += costs.size;
    const splits = (first) => { const s = first ? [1] : []; let left = m - s.length; for (; left >= 2; left -= 2) s.push(2); if (left) s.push(1); return s; };
    const draft = (order, sizes) => {
      tried++;
      const d = arrangeSafely(order, sizes, { effort: 0, flaps: false, fan });
      if (!d) return Infinity;
      return (d.width + 0.8) ** narrow * (d.stations.reduce((sum, s, k) => sum + (s.b === null ? 45 : 68) + 3 * (d.stations[k + 1]?.nodes.length ?? d.width), 45) + 60 * fan);
    };
    // The guide is rough, so the natural orders get a chance as well.
    const orders = new Map([...top([...costs.values()], some(24)).map((c) => c.order), ...(best ? [best.diagram.order] : []), ...starts].map((o) => [o.join(), o]));
    let pool = [...orders.values()].flatMap((order) => [splits(false), splits(true)].filter((s) => s.includes(2)).map((sizes) => ({ order, sizes, cost: draft(order, sizes) })));
    for (const start of top(pool, some(4))) {
      let current = start;
      for (let stale = 0; stale < some(80); stale++) {
        const order = [...current.order];
        order.splice(Math.floor(random() * n), 0, order.splice(Math.floor(random() * n), 1)[0]);
        const c = draft(order, current.sizes);
        if (c < current.cost) { current = { order, sizes: current.sizes, cost: c }; pool.push(current); stale = 0; }
      }
    }
    let found = null;
    const attempt = (order, sizes, flaps, options) => {
      tried++;
      const diagram = arrangeSafely(order, sizes, { flaps, fan, ...(huge ? { effort: 0 } : {}), ...options }), limit = Math.min(found?.size ?? Infinity, best ? best.size * WORTH : ceiling) * (flaps ? WORTH : 1);
      if (!diagram || (flaps && !diagram.stations.some((s) => s.rod))) return;
      const size = measure(diagram, limit);
      if (size < limit) found = { size, diagram };
    };
    pool = top(pool, some(12));
    for (const { order, sizes } of pool) attempt(order, sizes, false);
    const { order, sizes } = found?.diagram ?? pool[0] ?? {};
    if (order && !huge) for (let i = 0; i < some(12); i++) attempt(order, sizes, i % 3 === 2, { random });
    return found;
  };
  if (!stacked) for (let fan = 0; fan <= MAX_FAN && n - fan >= 2; fan++) best = searchFan(fan) ?? best;
  // Fewer layers win unless more make a real difference.
  if (many) best = one(best ? best.size / WORTH : ceiling) ?? best;
  return best && { ...best.diagram, size: best.size, tried: seen.size + tried };
}

/** Follow the switches, for the marble that starts at `start`. Returns the track taken below every station. */
export function route(diagram, bits, start = 0) {
  let from = start;
  return diagram.stations.map(({ a, b, flip, nodes }) => {
    const node = nodes[from], layer = node.cells[a === null ? 0 : bits[a]], exit = node.exit[layer];
    const side = exit.length === 1 ? 0 : Boolean(bits[b]) !== flip ? 1 : -1;
    const step = { from, layer, side, to: exit[side === 1 ? 1 : 0] };
    from = step.to;
    return step;
  });
}

/** What the marble writes on its way down, one bit for every station that writes. */
export const written = (diagram, bits) => route(diagram, bits).flatMap((step, k) => ((diagram.stations[k].write ?? null) === null ? [] : [{ bit: diagram.stations[k].write, value: (step.layer === FRONT) !== diagram.stations[k].inverse ? 1 : 0 }]));

/** The value of the bin a marble reaches. */
export function landing(diagram, bits, start = 0) {
  const last = route(diagram, bits, start).at(-1);
  if (!diagram.fan) return diagram.bins[last.to];
  let layer = last.layer;
  for (const { variable, cells } of diagram.fan.stages) {
    const from = cells.find((c) => c.layer === layer);
    if (from.list[last.to][bits[variable]]) layer = from.out;
  }
  return diagram.fan.trays.find((t) => t.layer === layer).fns[last.to];
}

/**
 * A small set of inputs that together send a marble down every track, and into
 * every slider cell from each layer it can arrive in.
 */
export function coveringInputs(diagram, seed = 5, given = []) {
  if (diagram.decks) return diagram.decks.reduce((inputs, d, i) => coveringInputs(d, seed + i, inputs), given);
  const { stations } = diagram, random = rng(seed), n = diagram.order.length;
  // Ways to be at a node: which layer the marble came down, and the bits so far.
  const starts = stations[0].nodes.map((_, i) => i), arrive = [new Map(starts.map((from) => [`${from},0`, { from, bits: [] }]))];
  stations.forEach(({ a, b, nodes }, k) => {
    arrive.push(new Map());
    for (const { from, bits } of arrive[k].values()) {
      for (const x of a === null ? [0] : [0, 1]) for (const y of b === null ? [0] : [0, 1]) {
        const step = turn(stations[k], nodes[from], x, y), key = `${step.to},${step.layer}`;
        if (!arrive[k + 1].has(key)) arrive[k + 1].set(key, { from: step.to, bits: [...bits, ...(a === null ? [] : [[a, x]]), ...(b === null ? [] : [[b, y]])] });
      }
    }
  });
  const covered = new Set(), inputs = [...given];
  const cover = (bits) => starts.forEach((start) => {
    let layer = 0;
    route(diagram, bits, start).forEach((s, k) => { covered.add(`${k},${s.from},${layer},${s.layer},${s.side}`); layer = s.layer; });
  });
  given.forEach(cover);
  stations.forEach(({ a, b, nodes }, k) => {
    for (const [key, { from, bits: before }] of arrive[k]) {
      for (const x of a === null ? [0] : [0, 1]) for (const y of b === null ? [0] : [0, 1]) {
        const step = turn(stations[k], nodes[from], x, y);
        if (covered.has(`${k},${key},${step.layer},${step.side}`)) continue;
        const bits = Array.from({ length: n }, () => +(random() < 0.5));
        for (const [v, value] of [...before, ...(a === null ? [] : [[a, x]]), ...(b === null ? [] : [[b, y]])]) bits[v] = value;
        cover(bits);
        inputs.push(bits);
      }
    }
  });
  // Below that, every way through the fan sliders.
  const rest = diagram.fan?.stages.map((s) => s.variable) ?? [];
  if (rest.length) {
    const ends = (bits) => starts.map((start) => { const { to, layer } = route(diagram, bits, start).at(-1); return `${to},${layer},${rest.map((v) => bits[v])}`; });
    const used = new Set(inputs.flatMap(ends));
    for (const [key, { bits: before }] of arrive.at(-1)) for (let r = 0; r < 2 ** rest.length; r++) {
      const tail = rest.map((v, i) => [v, (r >> i) & 1]);
      if (used.has(`${key},${tail.map((t) => t[1])}`)) continue;
      const bits = Array.from({ length: n }, () => +(random() < 0.5));
      for (const [v, value] of [...before, ...tail]) bits[v] = value;
      ends(bits).forEach((end) => used.add(end));
      inputs.push(bits);
    }
  }
  return inputs;
}

function turn({ flip }, node, x, y) {
  const layer = node.cells[x], exit = node.exit[layer], side = exit.length === 1 ? 0 : Boolean(y) !== flip ? 1 : -1;
  return { layer, side, to: exit[side === 1 ? 1 : 0] };
}

function* moves(order) {
  for (let from = 0; from < order.length; from++) {
    for (let to = 0; to < order.length; to++) {
      if (from === to) continue;
      const o = [...order];
      o.splice(to, 0, o.splice(from, 1)[0]);
      yield o;
      if (from < to) { const s = [...order]; [s[from], s[to]] = [s[to], s[from]]; yield s; }
    }
  }
}

function* permutations(items) {
  if (items.length <= 1) { yield items; return; }
  for (let i = 0; i < items.length; i++) {
    for (const rest of permutations(items.filter((_, j) => j !== i))) yield [items[i], ...rest];
  }
}

function shuffle(a, random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Small seeded random generator (mulberry32), so results are repeatable. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
