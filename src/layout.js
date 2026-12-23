// Places the machine in space. Units are millimetres; x points right, y down
// and z towards the viewer. The front layer's floor is z = 0.
//
// Every station starts in one of two ways. A depth slider is a bar as deep as
// both layers, full of chutes. Whichever layer a marble arrives in, the chute
// above it leads to the front or to the back. A rod does the same with flaps. It
// runs across the machine inside the wall between the layers. A flap leaning
// back sends marbles to the front, and one leaning forward sends them to the
// back. A side slider may follow. It lies inside the wall
// between the layers, with a wedge into each, and the marble rolls off the far
// side of the wedge.
import { FRONT, BACK } from './diagram.js';

const rad = (deg) => (deg * Math.PI) / 180;

/** All dimensions, derived from the marble's diameter. */
export function dimensions(marble = 16, rods = false) {
  const d = marble;
  const track = d + Math.max(1.2, 0.1 * d); // channel width
  const deep = d + 0.9;                     // channel depth
  const wall = 1.6;                         // thinnest wall anywhere
  const mid = rods ? 4.6 : 3;               // wall between the layers; holds the rods and side sliders
  const back = deep + mid;                  // how far the back layer's floor is behind the front's
  const fit = 0.35;                         // clearance around sliders
  const fork = rad(55);                     // angle of the left and right exits, from horizontal
  const shift = 0.4 * d;                    // travel of a side slider each way from the middle
  // Room for error: how far off a slider may sit, and spare width in any gap.
  const slack = { slider: 0.6, fit: 1.2 };
  const wedge = {
    half: 0.25 * d,
    // Distance below the fork point. Low enough that the marble always fits
    // between the wedge's tip and the outer wall, measured square to the exit.
    top: (d + slack.fit - track / 2 - (shift - 0.5 - slack.slider) * Math.sin(fork)) / Math.cos(fork),
    bottom: track / 2 / Math.cos(fork) - 1, // just above the fixed ridge
  };
  // A chute slopes at 45 degrees. Turning onto it, the marble passes between
  // the slope and the edge of the floor it is leaving. That gap, measured
  // square to the slope, must fit the largest marble with a little to spare,
  // so the slope starts a little way down.
  const lead = Math.SQRT2 * (d + 0.7) - deep;
  // A flap's slope starts lower still: it may not be quite home, and it needs
  // room to swing past the wall above it.
  // Marbles roll on both of its faces, so it is a teardrop around its rod: `tip`
  // is half its thickness at the far end.
  const rod = { r: 2, tip: 0.8 };
  const below = deep + mid / 2 + rod.r * Math.SQRT2; // from the top of the slope to the rod
  const arm = (deep - 0.3 + mid / 2) * Math.SQRT2 - rod.tip, swing = Math.hypot(arm, rod.tip);
  const high = Math.max(Math.SQRT2 * (d + 1.7) - deep, swing + 0.4 - below);
  const slope = rad(50); // tracks are never shallower than this
  return {
    slope,
    // Straight run between a chute and the nearest bend. A chute is straight to
    // its end, so a bend any closer would leave less than a track's width
    // between the chute's corner and the far wall of the bend.
    entry: (track / 2) * Math.tan((Math.PI / 2 - slope) / 2) + 0.6,
    d, r: d / 2, track, deep, wall, mid, back, fit, fork, shift, wedge,
    chute: { lead, drop: back + 0.3, height: lead + back + 0.3 + 0.5 },
    flap: { ...rod, lead: high, arm, swing, axis: high + below, height: high + below + rod.r + fit },
    exit: Math.max(shift + wedge.half + 0.8, (track + wall) / 2 / Math.sin(fork) + 0.05),
    // Two forks that share an exit: a marble leaving one must fit past the
    // other's wedge, even when that wedge is pushed towards it.
    sharedExit: shift + wedge.half + track / Math.sin(fork),
    settle: 0.25 * d,  // straight run between the two sliders of a station
    bin: 1.1 * d,
    funnel: 0.6 * d,
    label: 10,
    rail: 8,           // frame at the sides, holds the screws
    floor: 1.6, window: 1.6,
    stop: 3,           // plates at a depth slider's ends that limit its travel
  };
}

export const depthOf = (dim, layers = 2) => dim.window + dim.deep + (layers - 1) * dim.back + dim.floor;
/** From one deck to the next: both layers and the floor behind them. */
export const deckDepth = (dim) => dim.deep + dim.back + dim.floor;

/**
 * A paddle wheel beside a track, turned by the marbles that pass. A paddle that
 * points straight at a marble can not turn, and would wedge it against the far
 * wall. So the track has a round bay opposite the wheel, and there is always room
 * for a marble to go round the tips of the paddles, even if the wheel is stuck.
 */
export function wheelOf({ d, track }) {
  const r = 0.7 * d, axle = 0.9 * d, bay = r + d + 0.03 * d + 0.9, wall = axle + track / 2; // distances from the axle
  return { r, axle, room: r + 0.6, bay, aside: bay - wall, half: Math.sqrt(bay ** 2 - wall ** 2), thick: 1.6, pin: 1.5, hub: 2.8, paddles: 4 };
}

/**
 * Lay the diagram out with depth-slider cells `pitch` apart. A diagram for
 * several decks becomes several plans, one behind the other, with everything
 * they share at the same height. Gives up and returns null as soon as
 * over(width, height) says that this is too big. `wheels` puts a paddle wheel
 * at the top, next to every marble of the front deck, and `spare` adds more
 * where there is room. That is slow, so it can wait until the layout is final.
 */
export function layout(diagram, dim, pitch, { over = () => false, wheels = false, spare = false } = {}) {
  const decks = (diagram.decks ?? [diagram]).map((d, i) => placeRows(d, dim, pitch, over, wheels && i === 0));
  if (decks.includes(null)) return null;
  const inner = Math.max(...decks.map((d) => d.high - d.low)), width = inner + 2 * dim.rail;
  for (const d of decks) {
    d.move = dim.rail - d.low + (inner - d.high + d.low) / 2;
    d.xs = d.xs.map((row) => row.map((x) => x + d.move));
  }
  return stack(decks, dim, pitch, width, over, wheels, spare);
}

/** Positions from left to right, for every row of one deck. */
function placeRows(diagram, dim, pitch, over, wheels) {
  const { stations } = diagram, unit = pitch / 2, h = dim.track / 2, wheel = wheelOf(dim), beside = wheel.axle + wheel.room + dim.wall;

  // How close neighbours in each row may be, in units of half a cell.
  const { fan } = diagram, rows = [...stations.map((s) => s.nodes), ...(fan ? fan.lanes : [diagram.bins])];
  const rules = rows.map((nodes, k) => nodes.slice(1).map((b, i) => {
    if (k >= stations.length) return { near: true, far: fan?.stages.length ? 4 : 3 };
    const a = nodes[i];
    let need = k ? 0 : wheels ? beside + h + wheel.aside : dim.track + 6; // each marble has its own way in
    for (const layer of [FRONT, BACK]) {
      const p = a.exit[layer], q = b.exit[layer];
      if (!p !== !q) need = Math.max(need, ((p ?? q).length === 2 ? dim.exit : 0) + (dim.track + dim.wall) / 2); // leave half the room to whoever comes next
      if (!p || !q) continue;
      const reach = (p.length === 2 ? dim.exit : 0) + (q.length === 2 ? dim.exit : 0);
      need = Math.max(need, p.at(-1) !== q[0] ? reach + dim.track + dim.wall : Math.max(reach, p.length === 2 && q.length === 2 ? dim.sharedExit : 0));
    }
    // One cell can serve two neighbours if both want the same kind of chute.
    if (stations[k].rod) return { near: need <= pitch + 1e-9, far: Math.max(2, Math.ceil(need / unit - 1e-9)) };
    return { near: a.cells[1] === b.cells[0] && need <= pitch + 1e-9, far: Math.max(4, Math.ceil(need / unit - 1e-9)) };
  }));

  // Even with no sideways tracks at all, it can not be smaller than this.
  const narrowest = Math.max(...rules.map((row) => row.reduce((sum, g) => sum + (g.near ? 2 : g.far), 0) * unit)) + dim.track + 2 * (dim.wall + dim.rail);
  if (over(narrowest, stations.length * (dim.chute.height + 2 * dim.entry) + dim.funnel + dim.bin + dim.label)) return null;

  // Tracks between rows, as [from, to, sideways offset at the start].
  const links = stations.map((s) => s.nodes.flatMap((n, from) => [FRONT, BACK].flatMap((layer) => (n.exit[layer] ?? []).map((to, i, all) => (
    { from, to, layer, side: all.length === 1 ? 0 : i ? 1 : -1 })))));
  const off = (e) => (e.side * dim.exit) / unit;
  const at = rows.map((nodes, k) => { let x = 0; const xs = nodes.map((_, i) => (i ? (x += rules[k][i - 1].near ? 2 : rules[k][i - 1].far) : 0)); return xs.map((v) => v - Math.round(x / 2)); });
  const below = (k, layer) => k + 1 + (fan && k === stations.length - 1 ? layer : 0);
  const settle = (k) => {
    const pulls = rows[k].map(() => []);
    if (!pulls.length) return false;
    const up = Math.min(k, stations.length) - 1;
    if (k > 0) for (const e of links[up]) if (below(up, e.layer) === k) pulls[e.to].push(at[up][e.from] + off(e));
    if (k < links.length) for (const e of links[k]) pulls[e.from].push(at[below(k, e.layer)][e.to] - off(e));
    const next = nearest(pulls, rules[k]), moved = next.some((x, i) => x !== at[k][i]);
    at[k] = next;
    return moved;
  };
  for (let round = 0; round < 10; round++) {
    let moved = false;
    for (let k = rows.length - 1; k >= 0; k--) moved = settle(k) || moved;
    for (let k = 0; k < rows.length; k++) moved = settle(k) || moved;
    if (!moved) break;
  }
  const xs = at.map((r) => r.map((v) => v * unit));

  // The frame goes round the widest thing: a fork, a track or a bin. Depth
  // sliders pass right through it.
  const reach = (row, k) => {
    const forks = k < stations.length && stations[k].nodes.some((n) => n.exit.some((e) => e?.length === 2));
    const side = (forks ? dim.exit : 0) + h + dim.wall;
    return [row[0] - side, row.at(-1) + side];
  };
  const spans = xs.map(reach).filter((s) => !Number.isNaN(s[0]));
  let low = Math.min(...spans.map((s) => s[0])), high = Math.max(...spans.map((s) => s[1])), side = 1;
  if (wheels) {
    const [first, last] = [xs[0][0], xs[0].at(-1)];
    if (first === last && first - low > high - last) { side = -1; low = Math.min(low, first - beside); high = Math.max(high, last + h + wheel.aside + dim.wall); } else { low = Math.min(low, first - h - wheel.aside - dim.wall); high = Math.max(high, last + beside); }
  }
  return { diagram, stations, fan, rows, links, below, xs, low, high, side };
}

/** Everything from top to bottom, for all decks together. */
function stack(decks, dim, pitch, width, over, wheels, spare) {
  const h = dim.track / 2, [{ stations, fan }] = decks, plans = decks.map(() => ({ tracks: [], sliders: [] })), step = dim.bin + dim.label;
  // The least height still to come below each station.
  const middle = (dim.wedge.top + dim.wedge.bottom) / 2, forked = stations.map((_, k) => decks.some((d) => d.links[k].some((e) => e.side)));
  const forkRooms = stations.map((s) => Math.max(dim.settle, 7 + dim.wall - dim.wedge.top, s.rod ? 16 - dim.flap.r - middle : 0) + dim.exit * Math.tan(dim.fork)); // knobs must not touch
  const tall = (s) => (s.rod ? dim.flap.height : dim.chute.height + 2 * dim.fit);
  const least = stations.map((s, k) => tall(s) + dim.entry + (forked[k] ? forkRooms[k] : dim.entry)
    + Math.max(0, ...decks.flatMap(({ links, xs, below }) => links[k].map((e) => Math.abs(xs[k][e.from] + e.side * dim.exit - xs[below(k, e.layer)][e.to]) * Math.tan(dim.slope)))));
  let rest = least.reduce((a, b) => a + b, 0) + decks.length * step;
  const strips = [], wheel = wheelOf(dim), hubY = wheel.half + 1;
  let y = wheels ? hubY + wheel.half + dim.wall : dim.funnel;
  if (over(width, y + rest)) return null;
  const funnel = y;
  for (const [k, station] of stations.entries()) {
    const slot = [y, y + tall(station)];
    y = slot[1];
    const start = y - 0.5, forkY = forked[k] ? y + forkRooms[k] - dim.exit * Math.tan(dim.fork) : null, leave = y + (forked[k] ? forkRooms[k] : dim.entry);
    const routed = decks.map(({ xs, links, below, stations }, i) => {
      const row = xs[k], s = stations[k], { sliders } = plans[i];
      if (s.rod) {
        const flaps = [], chutes = [];
        s.nodes.forEach((n, i) => (n.cells[0] === n.cells[1] ? chutes.push({ x: row[i], layer: n.cells[0] }) : flaps.push({ x: row[i] })));
        const turn = s.nodes.find((n) => n.cells[0] !== n.cells[1]).cells[0] === BACK;
        sliders.push({
          kind: 'rod', station: k, variable: s.a, turn, axis: slot[0] + dim.flap.axis, slot, flaps, chutes,
          top: slot[1] - dim.fit - dim.flap.r - dim.flap.swing, bottom: slot[1], from: Math.min(...flaps.map((f) => f.x)) - h - 2,
        });
      } else sliders.push({
        kind: 'depth', station: k, variable: s.a, top: slot[0] + dim.fit, bottom: slot[1] - dim.fit, slot, pitch,
        cells: s.nodes.flatMap((n, i) => n.cells.map((layer, bit) => ({ x: row[i] + bit * pitch, layer }))).filter((c, i, all) => !all.slice(0, i).some((o) => Math.abs(o.x - c.x) < 1e-6)),
        from: -0.3 - dim.stop, to: width + 0.3 + pitch, // between its stops, when pulled out
      });
      const wedges = s.nodes.flatMap((n, i) => [FRONT, BACK].filter((l) => n.exit[l]?.length === 2).map((layer) => ({ x: row[i], layer })));
      if (wedges.length) {
        const xsOf = wedges.map((w) => w.x), end = dim.shift + dim.wedge.half + 3;
        sliders.push({
          kind: 'side', station: k, variable: s.b, flip: s.flip, forkY, wedges,
          top: forkY + dim.wedge.top - 3, bottom: forkY + dim.wedge.bottom + 3,
          slot: [forkY + dim.wedge.top - 3 - dim.fit, forkY + dim.wedge.bottom + 3 + dim.fit],
          from: Math.min(...xsOf) - end, to: Math.max(...xsOf) + end, // in the middle
        });
      }
      const edges = links[k].map((e) => ({ ...e, x0: row[e.from] + e.side * dim.exit, x1: xs[below(k, e.layer)][e.to] }));
      return [FRONT, BACK].map((layer) => routeLayer(edges.filter((e) => e.layer === layer), dim));
    });
    const fall = Math.max(0, ...routed.flat().map((p) => p.fall)), next = leave + fall + dim.entry;
    routed.forEach((placed, i) => {
      // The bins of each deck are lower than those in front of it.
      const row = decks[i].xs[k], end = next + (k === stations.length - 1 ? i * step : 0) + 0.5;
      for (const { slope, list } of placed) for (const { x0, x1, wait, ...e } of list) {
        const head = e.side ? [[row[e.from], start], [row[e.from], forkY], [x0, leave]] : [[x0, start]];
        const turn = leave + wait, land = turn + Math.abs(x1 - x0) * Math.tan(slope);
        plans[i].tracks.push({ ...e, level: k, points: distinct([...head, ...(x0 === x1 ? [] : [[x0, turn], [x1, land]]), [x1, end]]) });
      }
    });
    strips.push((leave + next) / 2);
    y = next;
    rest -= least[k];
    if (over(width, y + rest)) return null;
  }
  const front = decks[0], starts = decks.map((d) => d.xs[0]);
  const spinners = wheels ? starts[0].map((x, start) => ({ x: x + front.side * wheel.axle, y: hubY, side: front.side, start })) : [];
  if (wheels && spare) spinners.push(...spareWheels(front, plans[0], dim, width));
  if (fan) {
    const plan = withTrays({ width, ...plans[0], strips, starts: starts[0], funnel, wheels: spinners, dim, pitch }, fan, front.xs.slice(stations.length), y);
    return { plans: [plan], width, height: plan.height, depth: depthOf(dim, plan.trays.length), volume: plan.volume };
  }
  const done = decks.map(({ diagram, xs }, i) => {
    const binTop = y + i * step;
    return {
      width, height: binTop + step, ...plans[i], strips, funnel, binTop, starts: starts[i], wheels: i ? [] : spinners, dim, pitch, deck: i, ends: decks.slice(0, i + 1).map((_, j) => y + (j + 1) * step),
      bins: diagram.bins.map((fn, b) => ({ x: xs.at(-1)[b], fn })), stacked: decks.length > 1,
    };
  });
  return { plans: done, width, height: done.at(-1).height, depth: dim.window + decks.length * deckDepth(dim), volume: done.reduce((sum, p) => sum + width * p.height * deckDepth(dim), width * done[0].height * dim.window) };
}

/** The most wheels that are added just because there is room. */
const MAX_SPARE = 8;

/**
 * More paddle wheels, wherever a straight track of the front layer has free
 * space beside it. They only make the machine nicer to watch, so they must not
 * make it any bigger.
 */
function spareWheels({ links, xs }, { tracks, sliders }, dim, width) {
  const wheel = wheelOf(dim), h = dim.track / 2, found = [];
  /** Is a track too close to a wheel at `c`, or to the bay on the other side? */
  const crowded = (points, c, side) => {
    const past = (x) => (x - c[0]) * side + wheel.axle < 0; // on the side of the bay
    const spot = [c, [c[0] + 0.01, c[1]]], distance = polylineDistance(points, spot);
    return distance < wheel.room + h + dim.wall || (points.some(([x]) => past(x)) && distance < wheel.bay + h + dim.wall);
  };
  // Which marble uses which track.
  const owner = [xs[0].map((_, i) => i)];
  links.forEach((list, k) => { owner.push([]); for (const e of list) owner[k + 1][e.to] = owner[k][e.from]; });
  const front = tracks.filter((t) => t.layer === FRONT), slots = sliders.map((s) => s.slot);
  for (const t of front) t.points.slice(1).forEach(([x, y1], i) => {
    const [x0, y0] = t.points[i];
    if (Math.abs(x - x0) > 1e-6) return;
    // Enough room to fall straight again before whatever comes next.
    for (let y = y0 + wheel.half + 1; y <= y1 - wheel.half - 0.3 * dim.d; y += 3) for (const side of [-1, 1]) {
      const c = [x + side * wheel.axle, y], spot = [c, [c[0] + 0.01, y]];
      const ends = [c[0] + side * wheel.room, x - side * (h + wheel.aside)];
      if (Math.min(...ends) < dim.rail + dim.wall || Math.max(...ends) > width - dim.rail - dim.wall) continue;
      if (slots.some(([a, b]) => y + wheel.half + 1 > a && y - wheel.half - 1 < b)) continue;
      if (front.some((o) => o !== t && crowded(o.points, c, side))) continue;
      const rest = [t.points.slice(0, i + 1), t.points.slice(i + 1)].filter((p) => p.length > 1);
      if (rest.some((p) => polylineDistance(p, spot) < wheel.axle - 0.02)) continue;
      found.push({ x: c[0], y, side, start: owner[t.level][t.from], track: t });
      return;
    }
  });
  // Spread them out: always take the one furthest from those chosen so far.
  const chosen = [];
  while (chosen.length < MAX_SPARE) {
    const far = (w) => Math.min(...chosen.map((c) => Math.hypot(c.x - w.x, c.y - w.y)), 1e6 - w.y), next = found.filter((w) => !chosen.includes(w)).sort((a, b) => far(b) - far(a))[0];
    if (!next || (chosen.length && far(next) < 2 * wheel.bay + dim.wall)) break;
    chosen.push(next);
  }
  return chosen.map(({ track, ...w }) => w);
}

/** Height of the solid band above and below a fan slider, which holds the screws. */
const STRIP = 14;

/** The lower end of a machine with answers on several layers. */
function withTrays(plan, fan, xs, y) {
  const { dim, width, pitch, sliders, strips } = plan, step = dim.bin + dim.label;
  if (fan.stages.length) { strips.push(y + STRIP / 2); y += STRIP; }
  const top = y;
  for (const { variable, shift, cells } of fan.stages) {
    const tall = dim.chute.lead + shift * dim.back + 0.3 + 0.5 + 0.3 + 2 * dim.fit;
    sliders.push({ kind: 'fan', variable, shift, slot: [y, y + tall], top: y + dim.fit, bottom: y + tall - dim.fit, pitch, from: -0.3 - dim.stop, to: width + 0.3 + pitch,
      cells: cells.flatMap(({ side, layer, out, list }) => list.flatMap((cell, i) => cell.map((way, bit) => ({ x: xs[side][i] + bit * pitch, layer, out: way ? out : layer })))) });
    strips.push(y + tall + STRIP / 2);
    y += tall + STRIP;
  }
  // Like stairs: each layer ends below the one in front of it, so all can be read from the front.
  const used = [...fan.trays.map((t) => t.layer), ...fan.stages.flatMap((s) => s.cells.flatMap((c) => [c.layer, ...(c.list.some((l) => l.includes(1)) ? [c.out] : [])])), 0, 1];
  const low = Math.min(...used), high = Math.max(...used), trays = [], bins = [], runs = [];
  let end = y;
  for (let layer = low; layer <= high; layer++) {
    const tray = fan.trays.find((t) => t.layer === layer), begin = end;
    if (tray || layer === 0) end += step;
    trays.push({ layer, from: layer === 0 || layer === 1 ? 0 : top - STRIP, top: begin, end });
    tray?.fns.forEach((fn, i) => { if (fn !== null) bins.push({ x: xs[tray.side][i], fn, layer, top: begin, end, z: -layer * dim.back }); });
  }
  const topOf = (layer) => trays[layer - low].top + dim.bin;
  fan.stages.forEach(({ cells }, j) => {
    const start = sliders.at(j - fan.stages.length).slot[1] - 0.5, stop = sliders[sliders.length - fan.stages.length + j + 1]?.slot[0] + 0.5;
    for (const { side, layer, out, list } of cells) list.forEach((cell, i) => { for (const way of new Set(cell)) { const to = way ? out : layer; runs.push({ layer: to, x: xs[side][i], y0: start, y1: j + 1 < fan.stages.length ? stop : topOf(to) }); } });
  });
  // Straight down through the band above the first fan slider.
  if (fan.stages.length) fan.lanes.forEach((fns, layer) => fns.forEach((_, i) => runs.push({ layer, x: xs[layer][i], y0: top - STRIP - 0.5, y1: top + 0.5 })));
  if (!fan.stages.length) for (const b of bins) runs.push({ layer: b.layer, x: b.x, y0: y - 0.5, y1: b.top + dim.bin });
  for (const s of sliders) if (s.kind === 'fan') Object.assign(s, { low, high, z: -low * dim.back });
  const volume = trays.reduce((sum, t) => sum + width * (t.end - t.from) * dim.back, width * trays[0].end * (dim.window + dim.floor - dim.mid));
  return { ...plan, binTop: y, height: end, trays, bins, runs, volume, low, high, fanTop: fan.stages.length ? top : Infinity };
}

const distinct = (points) => points.filter(([x, y], i) => !i || Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) > 1e-6);

/**
 * Decide when each track of one layer moves sideways, and how steeply, so that
 * walls between them stay thick enough and the whole band is as low as possible.
 */
function routeLayer(edges, dim) {
  let best = null;
  for (const slope of [dim.slope, rad(58), rad(66), rad(73), rad(79)]) {
    const list = edges.map((e) => ({ ...e, wait: 0 })), tan = Math.tan(slope);
    const shape = (e) => { const end = e.wait + Math.abs(e.x1 - e.x0) * tan; return [[e.x0, -0.01], [e.x0, e.wait], [e.x1, end], [e.x1, Math.max(end, 0) + 400]]; };
    // Two tracks far enough apart sideways can not clash, and a pair that has
    // not moved since it was last checked is still fine.
    const spans = list.map((e) => [Math.min(e.x0, e.x1), Math.max(e.x0, e.x1)]), fine = new Map(), least = dim.track + dim.wall - 0.01;
    const clear = (i, j) => {
      if (Math.max(spans[j][0] - spans[i][1], spans[i][0] - spans[j][1]) >= least) return true;
      const key = i * list.length + j, waits = list[i].wait * 4096 + list[j].wait;
      if (fine.get(key) === waits) return true;
      if (closer(shape(list[i]), shape(list[j]), least)) return false;
      fine.set(key, waits);
      return true;
    };
    let ok = false;
    for (let round = 0; round < 250 && !ok; round++) {
      ok = true;
      for (let i = 0; i < list.length; i++) {
        // Compare with the nearest few tracks that lead somewhere else.
        for (let j = i + 1, seen = 0; j < list.length && seen < 3; j++) {
          const p = list[i], q = list[j];
          if (p.to === q.to) continue;
          seen++;
          if (clear(i, j)) continue;
          ok = false;
          const right = [p, q].map((e) => Math.sign(e.x1 - e.x0));
          // The one behind waits for the one in front to get out of the way.
          if (right[0] > 0 && right[1] >= 0) p.wait += 1;
          else if (right[1] < 0 && right[0] <= 0) q.wait += 1;
          else if (right[0] > 0) p.wait += 1;
          else if (right[1] < 0) q.wait += 1;
          else { round = 250; }
        }
      }
      if (best && Math.max(...list.map((e) => e.wait)) > best.fall) break;
    }
    if (!ok) continue;
    const fall = Math.max(0, ...list.map((e) => (e.x0 === e.x1 ? 0 : e.wait + Math.abs(e.x1 - e.x0) * tan)));
    if (!best || fall < best.fall - 1e-9) best = { fall, slope, list };
    if (!edges.some((e) => e.x0 !== e.x1)) break;
  }
  if (!best) throw new Error('could not route the tracks');
  return best;
}

/**
 * Integer positions, in order, as close as possible to what each node is pulled
 * towards. Neighbours must be 2 apart if `near` is allowed, or at least `far`.
 * Solved exactly by dynamic programming.
 */
export function nearest(pulls, rules) {
  const all = pulls.flat(), room = rules.reduce((s, r) => s + r.far, 0) + 4;
  const low = Math.floor(Math.min(...all)) - room, size = Math.ceil(Math.max(...all)) + room - low + 1;
  // The cost of position x is a·x² - b·x, plus something that does not matter.
  const cost = (p) => { let a = 0, b = 0; for (const v of p) { a++; b += v; } const n = Math.max(1, a); return [a / n + 1e-4, (2 * b) / n]; };
  let last = new Float64Array(size), [a, b] = cost(pulls[0]);
  for (let i = 0, x = low; i < size; i++, x++) last[i] = (a * x - b) * x;
  const from = [];
  for (let n = 1; n < pulls.length; n++) {
    const { near, far } = rules[n - 1], now = new Float64Array(size).fill(Infinity), back = new Int32Array(size).fill(-1);
    [a, b] = cost(pulls[n]);
    let best = Infinity, where = -1;
    for (let i = near ? Math.min(2, far) : far, x = low + i; i < size; i++, x++) {
      if (i >= far && last[i - far] < best) { best = last[i - far]; where = i - far; }
      let c = best, w = where;
      if (near && last[i - 2] < c) { c = last[i - 2]; w = i - 2; }
      if (w >= 0) { now[i] = c + (a * x - b) * x; back[i] = w; }
    }
    from.push(back); last = now;
  }
  let i = last.indexOf(Math.min(...last));
  const out = [i];
  for (let n = from.length - 1; n >= 0; n--) { i = from[n][i]; out.unshift(i); }
  return out.map((v) => v + low);
}

/** The same as polylineDistance(p, q) < limit, but quicker to answer. */
export function closer(p, q, limit) {
  for (let i = 1; i < p.length; i++) {
    const [ax, ay] = p[i - 1], [bx, by] = p[i], x0 = Math.min(ax, bx) - limit, x1 = Math.max(ax, bx) + limit, y0 = Math.min(ay, by) - limit, y1 = Math.max(ay, by) + limit;
    for (let j = 1; j < q.length; j++) {
      const [cx, cy] = q[j - 1], [dx, dy] = q[j];
      if ((cx >= x1 && dx >= x1) || (cx <= x0 && dx <= x0) || (cy >= y1 && dy >= y1) || (cy <= y0 && dy <= y0)) continue;
      if (crosses(p[i - 1], p[i], q[j - 1], q[j]) || toSegment(p[i - 1], q[j - 1], q[j]) < limit || toSegment(p[i], q[j - 1], q[j]) < limit
        || toSegment(q[j - 1], p[i - 1], p[i]) < limit || toSegment(q[j], p[i - 1], p[i]) < limit) return true;
    }
  }
  return false;
}

export function polylineDistance(p, q) {
  let best = Infinity;
  for (let i = 1; i < p.length; i++) {
    for (let j = 1; j < q.length; j++) {
      if (crosses(p[i - 1], p[i], q[j - 1], q[j])) return 0;
      best = Math.min(best, toSegment(p[i - 1], q[j - 1], q[j]), toSegment(p[i], q[j - 1], q[j]),
        toSegment(q[j - 1], p[i - 1], p[i]), toSegment(q[j], p[i - 1], p[i]));
    }
  }
  return best;
}

const turnOf = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const crosses = (a, b, c, d) => turnOf(a, b, c) * turnOf(a, b, d) < 0 && turnOf(c, d, a) * turnOf(c, d, b) < 0;

function toSegment([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
