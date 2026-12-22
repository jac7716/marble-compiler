// Turns a truth table into a planar decision diagram.
//
// A normal binary decision diagram shares every repeated node, but its edges
// can cross, and marble tracks on a flat board cannot. So this diagram only
// shares nodes that end up side by side. The order of the variables decides
// how much sharing happens, and therefore how wide the machine is, so the
// compiler searches for a good one.

/**
 * Build the diagram for one variable order. order[k] is the variable tested at
 * level k (0 = top). If flips[k] is true, a 1 sends the marble left.
 *
 * levels[k] lists the nodes of level k from left to right. Each has `left` and
 * `right`, indices into levels[k + 1]; they are equal when the node ignores
 * its variable. In the last level, `fn` is an index into the output labels.
 */
export function buildDiagram(table, order, flips) {
  const n = order.length;
  let ids = new Array(table.length);
  for (let path = 0; path < table.length; path++) {
    let row = 0;
    for (let k = 0; k < n; k++) {
      const goesRight = Boolean((path >> (n - 1 - k)) & 1);
      if (goesRight !== flips[k]) row |= 1 << order[k];
    }
    ids[path] = table[row];
  }

  // Number the distinct subfunctions from the bottom up. A node is identified
  // by its height (which variable it tests) and its two children, so equal
  // subfunctions always get equal ids.
  const nodes = new Map();
  let nextId = table.length + 1; // table entries are label ids, always smaller
  for (let height = 1; height <= n; height++) {
    const seen = new Map();
    ids = Array.from({ length: ids.length / 2 }, (_, i) => {
      const left = ids[2 * i], right = ids[2 * i + 1];
      if (left === right) return left;
      const key = left * 2 ** 24 + right;
      if (!seen.has(key)) {
        seen.set(key, nextId);
        nodes.set(nextId++, { height, left, right });
      }
      return seen.get(key);
    });
  }

  // Lay the levels out left to right, merging only neighbours.
  const levels = [[{ fn: ids[0] }]];
  for (let k = 0; k < n; k++) {
    const below = [];
    const place = (fn) => {
      if (below.at(-1)?.fn !== fn) below.push({ fn });
      return below.length - 1;
    };
    for (const node of levels[k]) {
      const def = nodes.get(node.fn);
      node.branches = def?.height === n - k;
      node.left = place(node.branches ? def.left : node.fn);
      node.right = node.branches ? place(def.right) : node.left;
    }
    levels.push(below);
  }

  const width = Math.max(...levels.map((l) => l.length));
  const total = levels.reduce((sum, l) => sum + l.length, 0);
  const switches = levels.flat().filter((x) => x.branches).length;
  return { order, flips, levels, width, switches, cost: width * 1000 + total };
}

/** Follow the diagram for one truth-table row; returns the output label id. */
export function walk(diagram, row) {
  let i = 0;
  diagram.order.forEach((v, k) => {
    const node = diagram.levels[k][i];
    const right = Boolean((row >> v) & 1) !== diagram.flips[k];
    i = right ? node.right : node.left;
  });
  return diagram.levels.at(-1)[i].fn;
}

/** Search variable orders and directions for the narrowest machine. */
export function optimize(table, n, { restarts = n > 8 ? 4 : 12, seed = 1 } = {}) {
  const natural = Array.from({ length: n }, (_, i) => i);
  const naive = buildDiagram(table, natural, natural.map(() => false));
  let best = naive, tried = 1;
  const attempt = (order, flips) => {
    tried++;
    const d = buildDiagram(table, order, flips);
    if (d.cost < best.cost) best = d;
    return d;
  };

  if (n <= 5) {
    // Small enough to try everything. Flipping every level only mirrors the
    // board, so the first level never needs flipping.
    for (const order of permutations(natural)) {
      for (let m = 0; m < 2 ** (n - 1); m++) attempt(order, order.map((_, k) => k > 0 && Boolean((m >> (k - 1)) & 1)));
    }
    return { best, naive, tried, exhaustive: true };
  }

  // Too many to try them all: improve step by step from several starts. For
  // each random start keep the best of a handful, so the climb begins well.
  const random = rng(seed);
  const starts = [natural, [...natural].reverse()].map((o) => [o, o.map(() => false)]);
  for (let r = 0; r < restarts; r++) {
    const tries = Array.from({ length: 24 }, () => [shuffle([...natural], random), natural.map(() => random() < 0.25)]);
    const costs = tries.map(([o, f]) => attempt(o, f).cost);
    starts.push(tries[costs.indexOf(Math.min(...costs))]);
  }
  for (const [order, flips] of starts) {
    let current = attempt(order, flips);
    for (let improved = true; improved;) {
      improved = false;
      for (const [order, flips] of neighbours(current)) {
        const d = attempt(order, flips);
        if (d.cost < current.cost) { current = d; improved = true; break; }
      }
    }
  }
  return { best, naive, tried, exhaustive: false };
}

function* neighbours({ order, flips }) {
  const n = order.length;
  for (let i = 0; i < n; i++) yield [order, flips.map((f, k) => (k === i ? !f : f))];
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
