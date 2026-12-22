// Places the diagram in space: x for every node, y for every level, and a
// centre line for every track. Units are millimetres, y points down.
//
// All switches are on the front board. A track that has to cross others drops
// to a board behind, runs sideways there, and rides a ramp back to the front.
//
// At each switch the marble meets a wedge on a sliding bar. The wedge sits a
// little left or right of the track's centre, so the marble rolls off the
// other side. One bar carries every wedge of its level, so one slider sets one
// input bit everywhere at once, and there is only ever one marble moving.

const rad = (deg) => (deg * Math.PI) / 180;

/** All dimensions, derived from the marble's diameter. */
export function dimensions(marble = 16) {
  const d = marble;
  const track = d + Math.max(1.2, 0.1 * d); // channel width and depth
  const wall = 2.4;                         // wall between vertical tracks
  const minWall = 1.6;                      // thinnest wall anywhere
  const fork = rad(55);                     // angle of the two exits, from horizontal
  const shift = 0.4 * d;                    // slider travel each side of centre
  // Room for error: how far off a slider may sit, and spare width in any gap.
  const slack = { slider: 0.6, fit: 1.2 };
  const wedge = {
    half: 0.25 * d,
    // Distance below the fork point. Low enough that the marble always fits
    // between the wedge's tip and the outer wall, measured square to the exit.
    top: (d + slack.fit - track / 2 - (shift - 0.5 - slack.slider) * Math.sin(fork)) / Math.cos(fork),
    bottom: track / 2 / Math.cos(fork) - 1,         // just above the fixed ridge
  };
  const board = { floor: 2, slot: 3.4 }; // the slot behind the front floor holds the sliders
  return {
    board,
    // How far behind the front board's floor the floor of layer j is.
    behind: (j) => (j === 0 ? 0 : board.slot + j * (board.floor + track)),
    // Ramps slope at 45 degrees. Turning onto one, a marble passes between a
    // corner and the slope, so the slope is set back until that gap, measured
    // square to it, is a full track wide.
    setBack: track * (Math.SQRT2 - 1) + 0.2,
    d, r: d / 2, track, wall, minWall, fork, shift, wedge,
    pitch: track + wall,
    // Sideways reach of a fork. It must leave a wall between the two exits,
    // keep neighbouring wedges apart, and keep a wall between the slanted
    // tracks of neighbouring forks that share an exit.
    exit: Math.max((track + wall) / 2, shift + wedge.half + 0.8, (track + minWall) / 2 / Math.sin(fork) + 0.05),
    // Two switches that share an exit: a marble leaving one must fit past the
    // other's wedge, even when that wedge is pushed towards it. The gap is
    // measured square to the slope the marble is rolling down.
    sharedExit: shift + wedge.half + track / Math.sin(fork),
    entry: 0.95 * d,           // straight run before each switch
    bin: 1.5 * d,
    funnel: 1.1 * d,
    marginLeft: 14, marginRight: 14, marginBottom: 16,
    minSlope: rad(48),         // tracks are never shallower than this
  };
}

export function layout(diagram, dim) {
  const { levels } = diagram;
  const off = (node) => (node.branches ? dim.exit : 0);
  // Smallest allowed distance between neighbours in each level.
  const gaps = levels.map((level) => level.slice(1).map((b, i) => {
    const a = level[i];
    if (a.right === undefined) return dim.pitch;
    if (a.right !== b.left) return off(a) + off(b) + dim.pitch;
    return Math.max(dim.pitch, off(a) + off(b), a.branches && b.branches ? dim.sharedExit : 0);
  }));

  // Pull every node towards its parents and children, keeping the gaps.
  const xs = levels.map((level) => level.map((_, i) => (i - (level.length - 1) / 2) * dim.pitch));
  const relax = (k) => {
    const pulls = levels[k].map(() => []);
    if (k > 0) {
      levels[k - 1].forEach((p, i) => {
        pulls[p.left].push(xs[k - 1][i] - off(p));
        if (p.branches) pulls[p.right].push(xs[k - 1][i] + off(p));
      });
    }
    if (k < levels.length - 1) {
      levels[k].forEach((n, i) => {
        pulls[i].push(xs[k + 1][n.left] + off(n));
        if (n.branches) pulls[i].push(xs[k + 1][n.right] - off(n));
      });
    }
    xs[k] = separate(pulls.map((p) => p.reduce((a, b) => a + b, 0) / p.length), gaps[k]);
  };
  for (let round = 0; round < 80; round++) {
    for (let k = levels.length - 1; k >= 0; k--) relax(k);
    for (let k = 0; k < levels.length; k++) relax(k);
  }

  // Fit the board around whatever sticks out furthest: a track, a fork or the funnel.
  const reach = (node, k) => off(node) + dim.track / 2 + dim.wall + (k === 0 ? 7 : 0);
  const lowest = Math.min(...levels.map((level, k) => xs[k][0] - reach(level[0], k)));
  const highest = Math.max(...levels.map((level, k) => xs[k].at(-1) + reach(level.at(-1), k)));
  const shiftX = dim.marginLeft - lowest;
  const width = highest - lowest + dim.marginLeft + dim.marginRight;
  for (const row of xs) row.forEach((_, i) => { row[i] += shiftX; });

  // Stack the levels, giving each just enough height for its tracks.
  const forkHeight = dim.exit * Math.tan(dim.fork);
  const tracks = [], rows = [], ramps = [];
  let y = dim.funnel;
  levels.slice(0, -1).forEach((level, k) => {
    const forkY = y + dim.entry, exitY = forkY + forkHeight;
    const edges = level.flatMap((n, i) => (n.branches
      ? [{ from: i, to: n.left, side: -1, layer: n.leftLayer ?? 0 }, { from: i, to: n.right, side: 1, layer: n.rightLayer ?? 0 }]
      : [{ from: i, to: n.left, side: 0, layer: n.leftLayer ?? 0 }]));
    // Ramps cut through to the back, so they start clear of the slider's slot.
    const deep = edges.some((e) => e.layer);
    const leaveY = deep ? Math.max(exitY + 1, forkY + dim.wedge.bottom + 5) : exitY + 1;
    // At 45 degrees, a ramp is as tall as it is deep, plus the set-back.
    const ramp = (e) => (e.layer ? dim.behind(e.layer) + dim.setBack : 0);
    // When may a track start and stop moving sideways? Moving early is shorter,
    // but then it has to steer around the openings of other ramps. Try a few
    // policies and keep whichever makes this level shortest.
    const later = (e) => edges.filter((o) => o.layer > e.layer);
    const slowest = Math.max(...edges.map(ramp));
    const policies = [
      { before: () => slowest, after: () => slowest },
      { before: ramp, after: ramp },
      { before: (e) => Math.max(ramp(e), later(e).length ? dim.setBack + dim.behind(e.layer) + dim.track : 0), after: (e) => Math.max(ramp(e), ...later(e).map(ramp)) },
      { before: ramp, after: () => slowest },
      { before: () => slowest, after: ramp },
    ];
    const place = (fall, { before, after }) => edges.map((e) => {
      const x = xs[k][e.from], out = x + e.side * dim.exit, end = xs[k + 1][e.to], nextY = leaveY + fall, c = dim.setBack;
      const fork = [[x, y], [x, forkY], [out, exitY]], turn = [out, leaveY + before(e)], arrive = [end, nextY - after(e)];
      if (!e.layer) {
        const front = [...fork, turn, arrive, [end, nextY + dim.entry]];
        return { ...e, level: k, front, back: [], uses: [{ layer: 0, points: front }] };
      }
      const depth = dim.behind(e.layer);
      const back = [[out, leaveY], turn, arrive, [end, nextY - depth + 0.5]];
      // The ramps also take up room on every board they pass through.
      const uses = [{ layer: 0, points: [...fork, [out, leaveY + c + dim.track]] }, { layer: 0, points: [[end, nextY - depth - c], [end, nextY + dim.entry]] }, { layer: e.layer, points: back }];
      for (let i = 1; i < e.layer; i++) {
        uses.push({ layer: i, points: [[out, leaveY], [out, leaveY + c + dim.behind(i) + dim.track]] }, { layer: i, points: [[end, nextY - depth - c], [end, nextY - dim.behind(i)]] });
      }
      return {
        ...e, level: k, front: [...fork, [out, leaveY + 0.5]], back, uses,
        ramps: [{ x: out, y: leaveY, depth, way: 'back' }, { x: end, y: nextY - depth, depth, way: 'forward' }],
      };
    });
    const travel = (e) => Math.abs(xs[k][e.from] + e.side * dim.exit - xs[k + 1][e.to]);
    let fall = Infinity, placed = null;
    for (const policy of deep ? policies : policies.slice(0, 1)) {
      let f = Math.max(2, ...edges.map((e) => travel(e) * Math.tan(dim.minSlope) + policy.before(e) + policy.after(e)));
      while (f < Math.min(fall, 6000) && !wallsOk(place(f, policy), dim)) f = f * 1.02 + 0.5;
      if (f < Math.min(fall, 6000)) { fall = f; placed = place(f, policy); }
    }
    if (!placed) throw new Error('could not route the tracks');
    tracks.push(...placed.map(({ uses, ramps: _, ...t }) => t));
    ramps.push(...placed.flatMap((e) => e.ramps ?? []));
    rows.push({
      variable: diagram.order[k], flipped: diagram.flips[k], forkY,
      switches: level.map((n, i) => (n.branches ? xs[k][i] : null)).filter((x) => x !== null),
    });
    y = leaveY + fall;
  });
  const binTop = y;
  const height = binTop + dim.bin + dim.marginBottom;
  const bins = levels.at(-1).map((n, i) => ({ x: xs.at(-1)[i], fn: n.fn }));
  const layers = 1 + Math.max(0, ...tracks.map((t) => t.layer));
  return { width, height, tracks, rows, bins, ramps, layers, binTop, start: xs[0][0], dim };
}

/** Do all tracks that lead to different places keep a printable wall between them? */
function wallsOk(edges, dim) {
  const apart = dim.track + dim.minWall - 1e-6;
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const a = edges[i], b = edges[j];
      if (a.to === b.to) continue; // these may join anywhere
      for (const [m, u] of a.uses.entries()) {
        for (const [n, v] of b.uses.entries()) {
          if (u.layer !== v.layer) continue;
          // Two exits of one switch share their start, so compare them after it.
          const skip = a.from === b.from && m === 0 && n === 0 ? 2 : 0;
          if (polylineDistance(u.points.slice(skip), v.points.slice(skip)) < apart) return false;
        }
      }
    }
  }
  return true;
}

function polylineDistance(p, q) {
  let best = Infinity;
  for (let i = 1; i < p.length; i++) {
    for (let j = 1; j < q.length; j++) {
      // The tracks never cross, so the closest approach is at an endpoint.
      best = Math.min(best, toSegment(p[i - 1], q[j - 1], q[j]), toSegment(p[i], q[j - 1], q[j]),
        toSegment(q[j - 1], p[i - 1], p[i]), toSegment(q[j], p[i - 1], p[i]));
    }
  }
  return best;
}

function toSegment([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

/**
 * Closest positions to `wanted` that keep x[i+1] - x[i] >= gaps[i].
 * Subtracting the gaps turns this into isotonic regression, which the
 * pool-adjacent-violators algorithm solves exactly.
 */
export function separate(wanted, gaps) {
  const offset = [0];
  gaps.forEach((g) => offset.push(offset.at(-1) + g));
  const blocks = [];
  wanted.forEach((w, i) => {
    blocks.push({ mean: w - offset[i], count: 1 });
    while (blocks.length > 1 && blocks.at(-2).mean > blocks.at(-1).mean) {
      const b = blocks.pop(), a = blocks.pop();
      blocks.push({ mean: (a.mean * a.count + b.mean * b.count) / (a.count + b.count), count: a.count + b.count });
    }
  });
  return blocks.flatMap((b) => Array(b.count).fill(b.mean)).map((v, i) => v + offset[i]);
}
