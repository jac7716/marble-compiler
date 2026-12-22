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

export const MAX_LANES = 64;
export const FRONT = 0, BACK = 1;
/** Flaps are only used if they make the machine at least this much smaller. */
const WORTH = 0.9;

/** Shortest sequence that contains both `a` and `b` as subsequences. */
export function mergeOrders(a, b) {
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
    if (da < db || (da === db && i * m <= j * n)) out.push(a[i++]); else out.push(b[j++]);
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
export function arrange({ dd, root, order: base }, order, sizes, { effort = 1, random = null, flaps = true, crowd = 20 } = {}) {
  const stations = [];
  let row = [root], k = 0;
  for (const size of sizes) {
    const a = order[k], b = size === 2 ? order[k + 1] : null;
    k += size;
    const cut = (f, v, bit) => dd.restrict(f, base.indexOf(v), bit);
    const parts = row.map((f) => { const zero = cut(f, a, 0), one = cut(f, a, 1); return { zero, one, options: zero === one ? PLAIN : SPLIT }; });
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
      for (let i = 1; i < row.length; i++) room += size === 2 || (!rod && parts[i - 1].options[choice[i - 1]][1] !== parts[i].options[choice[i]][0]) ? 2 : 1;
      return room;
    };
    const cost = (choice, flip, rod) => mergedLength(...orders(choice, flip)) * 100 + Math.max(0, roomOf(choice, rod) - 4) * crowd + (rod ? 15 : 0) + (random ? random() * 130 : 0);
    // On a rod, a node that splits has no choice: `turn` 1 sends every 0 to the back.
    const ways = [{ rod: false }];
    if (flaps && parts.some((p) => p.options === SPLIT)) ways.push({ rod: true, turn: 0 }, { rod: true, turn: 1 });
    let best = { cost: Infinity };
    for (const { rod, turn } of ways) for (const flip of size === 2 ? [0, 1] : [0]) {
      const free = (i) => !rod || parts[i].options === PLAIN;
      for (const start of effort ? [row.map((_, i) => i % 2), row.map(() => 0)] : [row.map((_, i) => i % 2)]) {
        const choice = start.map((c, i) => (free(i) ? c : turn));
        let now = cost(choice, flip, rod);
        for (let pass = 0, improved = true; improved && pass < (effort ? 4 : 1); pass++) {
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
        if (now < best.cost) best = { cost: now, choice: [...choice], flip, rod };
      }
    }
    const { choice, flip } = best, seqs = orders(choice, flip), next = mergeOrders(...seqs);
    if (next.length > MAX_LANES) return null;
    // Where each layer's sequence sits inside the merged one.
    const places = seqs.map((s) => { let at = -1; return s.map((f) => { at = next.indexOf(f, at + 1); return at; }); });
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
    stations.push({ a, b, rod: best.rod, flip: Boolean(flip), room: roomOf(choice, best.rod), nodes });
    row = next;
  }
  const rows = [...stations.map((s) => s.nodes.length), row.length];
  return { order, sizes, stations, bins: row, width: Math.max(...rows), nodes: rows.reduce((x, y) => x + y, 0) };
}

/** The number of distinct subfunctions per level: a quick guide to the width. */
function quickCost({ dd, root, order: base }, order) {
  let set = [root], widest = 1, total = 1;
  for (const v of order) {
    const target = base.indexOf(v), next = new Set();
    for (const f of set) { next.add(dd.restrict(f, target, 0)); next.add(dd.restrict(f, target, 1)); }
    if (next.size > MAX_LANES) return Infinity;
    set = [...next]; widest = Math.max(widest, set.length); total += set.length;
  }
  return widest * 1000 + total;
}

/**
 * Find good machines for an analysed program. `measure` gives the size of an
 * arrangement in space, or Infinity if it is sure to be over the limit it is
 * given; the smallest wins. Returns null if nothing fits.
 */
export function plan(analysis, measure) {
  const { variables, order: found } = analysis, n = variables.length, natural = variables.map((_, i) => i);
  const interleaved = [...natural].sort((a, b) => variables[b].bit - variables[a].bit || a - b);
  const starts = [natural, found, interleaved, [...interleaved].reverse(), [...natural].reverse()];
  const seen = new Map();
  const quick = (o) => { const key = o.join(); if (!seen.has(key)) seen.set(key, { order: o, cost: quickCost(analysis, o) }); return seen.get(key).cost; };
  if (n <= 5) for (const o of permutations(natural)) quick(o);
  else {
    const random = rng(1), budget = n > 12 ? 1200 : 3000, all = [...starts];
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
    const d = arrange(analysis, order, sizes, { effort: 0, flaps });
    if (!d) return Infinity;
    const rows = [...d.stations.map((s) => (flaps ? s.room + (s.b === null ? 1 : 2) : (s.b === null ? 1.15 : 2.1) * s.nodes.length)), d.bins.length];
    const height = d.stations.reduce((sum, s, k) => sum + (s.b === null ? 45 : 68) + (s.rod ? 4 : 0) + 3 * rows[k + 1], 45);
    return (Math.max(...rows) + 0.8) * height;
  };
  const pairings = (first) => { const s = first ? [1] : []; let left = n - s.length; for (; left >= 2; left -= 2) s.push(2); if (left) s.push(1); return s; };
  const singles = n > 1 ? [2, ...Array(n - 2).fill(1)] : [1];
  const top = (list, count) => list.filter((x) => x.cost < Infinity).sort((x, y) => x.cost - y.cost).slice(0, count);
  const search = (flaps) => {
    let best = null;
    const random = rng(2);
    const attempt = (order, sizes, options) => {
      if (!four(sizes)) return;
      tried++;
      const diagram = arrange(analysis, order, sizes, { flaps, ...options });
      if (!diagram) return;
      const size = measure(diagram, best?.size ?? Infinity);
      if (size < (best?.size ?? Infinity)) best = { size, diagram };
    };
    // Draft the most promising orders, improve the best drafts, build those.
    let pool = [...seen.values()].filter((x) => x.cost < Infinity).sort((x, y) => x.cost - y.cost).slice(0, n <= 5 ? 120 : 60)
      .flatMap(({ order }) => (n > 1 ? [pairings(false), pairings(true), singles] : [[1]]).filter(four).map((sizes) => ({ order, sizes, cost: rough(order, sizes, flaps) })));
    pool = top(pool, n <= 5 ? 80 : 20);
    if (n > 2) {
      const limit = tried + (n > 10 ? 900 : 1500) / (flaps ? 2 : 1);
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
    for (const { order, sizes } of top(pool, n <= 5 ? 80 : 20)) attempt(order, sizes);
    if (best) for (let i = 0; i < 30; i++) attempt(best.diagram.order, best.diagram.sizes, { random, flaps: flaps && i % 3 > 0, crowd: flaps && i % 3 === 2 ? 45 : 20 });
    return best;
  };
  const plain = search(false), other = search(true), best = !plain || other?.size < plain.size * WORTH ? other : plain;
  return best && { ...best.diagram, tried: seen.size + tried };
}

/** Follow the switches. Returns the track taken below every station. */
export function route(diagram, bits) {
  let from = 0;
  return diagram.stations.map(({ a, b, flip, nodes }) => {
    const node = nodes[from], layer = node.cells[bits[a]], exit = node.exit[layer];
    const side = exit.length === 1 ? 0 : Boolean(bits[b]) !== flip ? 1 : -1;
    const step = { from, layer, side, to: exit[side === 1 ? 1 : 0] };
    from = step.to;
    return step;
  });
}

export const landing = (diagram, bits) => diagram.bins[route(diagram, bits).at(-1).to];

/**
 * A small set of inputs that together send a marble down every track, and into
 * every slider cell from each layer it can arrive in.
 */
export function coveringInputs(diagram, seed = 5) {
  const { stations } = diagram, random = rng(seed), n = diagram.order.length;
  // Ways to be at a node: which layer the marble came down, and the bits so far.
  const arrive = [new Map([['0,0', { from: 0, bits: [] }]])];
  stations.forEach(({ a, b, nodes }, k) => {
    arrive.push(new Map());
    for (const { from, bits } of arrive[k].values()) {
      for (const x of [0, 1]) for (const y of b === null ? [0] : [0, 1]) {
        const step = turn(stations[k], nodes[from], x, y), key = `${step.to},${step.layer}`;
        if (!arrive[k + 1].has(key)) arrive[k + 1].set(key, { from: step.to, bits: [...bits, [a, x], ...(b === null ? [] : [[b, y]])] });
      }
    }
  });
  const covered = new Set(), inputs = [];
  const cover = (bits) => {
    let layer = 0;
    route(diagram, bits).forEach((s, k) => { covered.add(`${k},${s.from},${layer},${s.layer},${s.side}`); layer = s.layer; });
  };
  stations.forEach(({ a, b, nodes }, k) => {
    for (const [key, { from, bits: before }] of arrive[k]) {
      for (const x of [0, 1]) for (const y of b === null ? [0] : [0, 1]) {
        const step = turn(stations[k], nodes[from], x, y);
        if (covered.has(`${k},${key},${step.layer},${step.side}`)) continue;
        const bits = Array.from({ length: n }, () => +(random() < 0.5));
        for (const [v, value] of [...before, [a, x], ...(b === null ? [] : [[b, y]])]) bits[v] = value;
        cover(bits);
        inputs.push(bits);
      }
    }
  });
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
