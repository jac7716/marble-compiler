// Turns a program's decision diagram into levels of switches and tracks.
//
// Every level tests one input bit. A marble enters at the top and each switch
// sends it left or right, so where it ends up is the answer. There are two ways
// to arrange that:
//
//   flat  Tracks never cross, so the machine is a single board. Only paths that
//         end up side by side can share a track.
//   deep  Tracks may pass behind each other, so every pair of paths that need
//         the same answer shares one. Programs that would be exponentially wide
//         on a flat board become a handful of lanes.
//
// In both, the order of the bits decides the size, so the compiler searches.

export const MAX_LANES = 64;

/** Levels for a flat machine. If flips[k] is true, a 1 sends the marble left. */
export function flatLevels({ dd, root, order: base }, order, flips) {
  const levels = [[{ fn: root }]];
  for (let k = 0; k < order.length; k++) {
    const target = base.indexOf(order[k]), below = [];
    const place = (fn) => {
      if (below.at(-1)?.fn !== fn) below.push({ fn });
      return below.length - 1;
    };
    for (const node of levels[k]) {
      const zero = dd.restrict(node.fn, target, 0), one = dd.restrict(node.fn, target, 1);
      node.branches = zero !== one;
      node.left = place(flips[k] ? one : zero);
      node.right = node.branches ? place(flips[k] ? zero : one) : node.left;
    }
    if (below.length > MAX_LANES) return null;
    levels.push(below);
  }
  return levels;
}

/** The distinct subfunctions at each level for a deep machine, unordered. */
function deepSets({ dd, root, order: base }, order) {
  const sets = [[root]];
  for (const v of order) {
    const target = base.indexOf(v), next = new Set();
    for (const f of sets.at(-1)) { next.add(dd.restrict(f, target, 0)); next.add(dd.restrict(f, target, 1)); }
    if (next.size > MAX_LANES) return null;
    sets.push([...next]);
  }
  return sets;
}

const cost = (levels) => (levels ? Math.max(...levels.map((l) => l.length)) * 1000 + levels.reduce((n, l) => n + l.length, 0) : Infinity);

/** Try orders (and, when they matter, directions) and keep the best. */
function search(n, starts, evaluate, useFlips, seed = 1) {
  const none = Array(n).fill(false);
  let best = { cost: Infinity }, tried = 0;
  const attempt = (order, flips) => {
    tried++;
    const c = evaluate(order, flips);
    if (c < best.cost) best = { cost: c, order, flips };
    return c;
  };
  if (n <= 5) {
    // Small enough for everything. Flipping every level only mirrors the
    // board, so the first level never needs flipping.
    for (const order of permutations(starts[0])) {
      for (let m = 0; m < (useFlips ? 2 ** (n - 1) : 1); m++) attempt(order, order.map((_, k) => k > 0 && Boolean((m >> (k - 1)) & 1)));
    }
    return { ...best, tried };
  }
  const random = rng(seed), all = starts.map((o) => [o, none]);
  const budget = n > 12 ? 1200 : 3000;
  for (let r = 0; r < (n > 8 ? 4 : 12); r++) {
    const tries = Array.from({ length: 16 }, () => [shuffle([...starts[0]], random), none.map(() => useFlips && random() < 0.25)]);
    const costs = tries.map((t) => attempt(...t));
    all.push(tries[costs.indexOf(Math.min(...costs))]);
  }
  for (const start of all) {
    let current = start, now = attempt(...start);
    if (now === Infinity) continue;
    for (let improved = true; improved && tried < budget;) {
      improved = false;
      for (const next of neighbours(current, useFlips)) {
        const c = attempt(...next);
        if (c < now) { current = next; now = c; improved = true; break; }
        if (tried >= budget) break;
      }
    }
  }
  return { ...best, tried };
}

/** Find a good flat and a good deep machine for an analysed program. */
export function plans(analysis) {
  const { variables, order } = analysis, n = variables.length, natural = variables.map((_, i) => i);
  const interleaved = [...natural].sort((a, b) => variables[b].bit - variables[a].bit || a - b);
  const starts = [natural, order, interleaved, [...interleaved].reverse(), [...natural].reverse()];
  const none = natural.map(() => false);
  const naive = flatLevels(analysis, natural, none);

  const flat = search(n, starts, (o, f) => cost(flatLevels(analysis, o, f)), true);
  const deep = search(n, starts, (o) => cost(deepSets(analysis, o)), false);
  const finish = (levels, o, flips, tried) => ({
    order: o, flips, levels, tried,
    width: Math.max(...levels.map((l) => l.length)),
    switches: levels.flat().filter((x) => x.branches).length,
    layers: Math.max(0, ...levels.flatMap((l) => l.flatMap((x) => [x.leftLayer ?? 0, x.rightLayer ?? 0]))) + 1,
    naiveWidth: naive ? Math.max(...naive.map((l) => l.length)) : null,
  });
  const result = {};
  if (flat.cost < Infinity) result.flat = finish(flatLevels(analysis, flat.order, flat.flips), flat.order, flat.flips, flat.tried);
  if (deep.cost < Infinity) {
    const { levels, flips } = arrange(analysis, deep.order, deepSets(analysis, deep.order));
    result.deep = finish(levels, deep.order, flips, deep.tried);
  }
  return result;
}

/**
 * Order the nodes of each level, and pick directions, so that few tracks cross
 * and none has far to go. Then give crossing tracks different layers.
 */
function arrange({ dd, order: base }, order, sets) {
  const n = order.length;
  const index = sets.map((s) => new Map(s.map((f, i) => [f, i])));
  const next = sets.slice(0, n).map((s, k) => {
    const target = base.indexOf(order[k]);
    return s.map((f) => [0, 1].map((b) => index[k + 1].get(dd.restrict(f, target, b))));
  });
  let places = sets.map((s) => s.map((_, i) => i)); // places[k][node] = position
  let flips = order.map(() => false);

  // Exits from left to right as target positions.
  const exits = (k, pl = places, fl = flips) => {
    const at = [];
    next[k].forEach((t, i) => { at[pl[k][i]] = t; });
    return at.flatMap(([zero, one]) => (zero === one ? [pl[k + 1][zero]] : fl[k] ? [pl[k + 1][one], pl[k + 1][zero]] : [pl[k + 1][zero], pl[k + 1][one]]));
  };
  // Roughly the millimetres of height the tracks below level k will need.
  const gapCost = (k, pl, fl) => {
    const e = exits(k, pl, fl), a = (e.length - 1) / 2, b = (sets[k + 1].length - 1) / 2;
    let reach = 0, sum = 0;
    e.forEach((t, i) => { const d = Math.abs((t - b) * 36 - (i - a) * 21); reach = Math.max(reach, d); sum += d; });
    return 42 * (assignLayers(e).count - 1) + reach + 0.05 * sum;
  };
  const total = (pl, fl) => next.reduce((s, _, k) => s + gapCost(k, pl, fl), 0);

  let best = { cost: total(places, flips), places, flips };
  const consider = () => { const c = total(places, flips); if (c < best.cost) best = { cost: c, places: places.map((p) => [...p]), flips: [...flips] }; };
  const rank = (keys) => { const p = []; keys.map((x, i) => [x, i]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).forEach(([, i], r) => { p[i] = r; }); return p; };
  for (let round = 0; round < 24; round++) {
    for (let k = 0; k < n; k++) { // downwards: sit below your parents
      const sum = sets[k + 1].map(() => 0), count = sets[k + 1].map(() => 0);
      next[k].forEach((t, i) => t.forEach((c, b) => { sum[c] += places[k][i] + ((b === 1) !== flips[k] ? 0.25 : -0.25); count[c]++; }));
      places[k + 1] = rank(sum.map((s, i) => s / count[i]));
    }
    consider();
    for (let k = n - 1; k >= 0; k--) { // upwards: sit above your children
      const lean = next[k].reduce((s, [z, o]) => s + Math.sign(places[k + 1][o] - places[k + 1][z]), 0);
      flips[k] = lean < 0;
      places[k] = rank(next[k].map((t) => (places[k + 1][t[0]] + places[k + 1][t[1]]) / 2));
    }
    consider();
  }
  ({ places, flips } = { places: best.places.map((p) => [...p]), flips: [...best.flips] });
  // Polish with small moves, recomputing only the two gaps they touch.
  const around = (k) => (k > 0 ? gapCost(k - 1, places, flips) : 0) + (k < n ? gapCost(k, places, flips) : 0);
  for (let pass = 0, improved = true; improved && pass < 8; pass++) {
    improved = false;
    for (let k = 0; k <= n; k++) {
      if (k < n) {
        const before = around(k);
        flips[k] = !flips[k];
        if (around(k) < before - 1e-6) improved = true; else flips[k] = !flips[k];
      }
      for (let i = 0; i < sets[k].length; i++) {
        for (let j = i + 1; j < sets[k].length; j++) {
          if (Math.abs(places[k][i] - places[k][j]) > 3) continue;
          const before = around(k);
          [places[k][i], places[k][j]] = [places[k][j], places[k][i]];
          if (around(k) < before - 1e-6) improved = true;
          else [places[k][i], places[k][j]] = [places[k][j], places[k][i]];
        }
      }
    }
  }

  const levels = sets.map((s, k) => { const row = []; s.forEach((fn, i) => { row[places[k][i]] = { fn, node: i }; }); return row; });
  for (let k = 0; k < n; k++) {
    const { layers } = assignLayers(exits(k));
    let e = 0;
    for (const node of levels[k]) {
      const [zero, one] = next[k][node.node].map((c) => places[k + 1][c]);
      node.branches = zero !== one;
      node.left = flips[k] ? one : zero;
      node.right = flips[k] ? zero : one;
      node.leftLayer = layers[e++];
      node.rightLayer = node.branches ? layers[e++] : node.leftLayer;
    }
  }
  return { levels, flips };
}

/**
 * Tracks leave from left to right and arrive at `targets`. Two that cross need
 * different layers. Taking the first layer that fits uses as few as possible.
 */
export function assignLayers(targets) {
  const last = [], layers = targets.map((t) => {
    let layer = last.findIndex((x) => x <= t);
    if (layer < 0) layer = last.length;
    last[layer] = t;
    return layer;
  });
  return { layers, count: last.length };
}

/** Follow the switches; returns every node visited, as positions per level. */
export function route(diagram, bits) {
  const path = [0];
  diagram.order.forEach((v, k) => {
    const node = diagram.levels[k][path[k]];
    path.push(Boolean(bits[v]) !== diagram.flips[k] ? node.right : node.left);
  });
  return path;
}

/** A small set of inputs that together send a marble down every track. */
export function coveringInputs(diagram, seed = 5) {
  const { levels, order, flips } = diagram, random = rng(seed), n = order.length;
  const arrive = levels.map(() => new Map([])); // how to reach each node
  arrive[0].set(0, []);
  for (let k = 0; k < n; k++) {
    for (const [i, turns] of arrive[k]) {
      const node = levels[k][i];
      for (const right of [false, true]) {
        const to = right ? node.right : node.left;
        if (!arrive[k + 1].has(to)) arrive[k + 1].set(to, [...turns, right]);
      }
    }
  }
  const covered = new Set(), inputs = [];
  for (let k = 0; k < n; k++) {
    levels[k].forEach((node, i) => {
      for (const right of [false, true]) {
        if (covered.has(`${k},${i},${right}`)) continue;
        const turns = [...arrive[k].get(i), right];
        while (turns.length < n) turns.push(random() < 0.5);
        const bits = Array(n).fill(0);
        turns.forEach((r, level) => { bits[order[level]] = +(r !== flips[level]); });
        const path = route(diagram, bits);
        turns.forEach((r, level) => covered.add(`${level},${path[level]},${r}`));
        inputs.push(bits);
      }
    });
  }
  return inputs;
}

function* neighbours([order, flips], useFlips) {
  const n = order.length;
  if (useFlips) for (let i = 0; i < n; i++) yield [order, flips.map((f, k) => (k === i ? !f : f))];
  for (let from = 0; from < n; from++) {
    for (let to = 0; to < n; to++) {
      if (from === to) continue;
      const o = [...order], f = [...flips];
      o.splice(to, 0, o.splice(from, 1)[0]);
      f.splice(to, 0, f.splice(from, 1)[0]);
      yield [o, f];
      if (from < to) {
        const so = [...order], sf = [...flips];
        [so[from], so[to]] = [so[to], so[from]];
        [sf[from], sf[to]] = [sf[to], sf[from]];
        yield [so, sf];
      }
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
