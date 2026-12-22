// A small physics engine for one marble rolling down a leaning board.
//
// The marble is a solid sphere touching the board's floor, so the motion is
// 2D: gravity along the board, bounces and friction against the walls (with
// spin), and drag from the floor. Units are millimetres and seconds.
import { wedgePolygon, sliderPosition } from './machine.js';
import { rng } from './diagram.js';

const G = 9810;
const STEP = 1 / 4000;
const BUCKET = 8;

export const DEFAULT_PHYSICS = { lean: 20, bounce: 0.4, friction: 0.3, floorFriction: 0.2 };

/** Pre-sorts the fixed walls into horizontal bands for fast lookup. */
export function createWorld(plan, region) {
  const bands = new Map();
  const add = (map, [ax, ay], [bx, by]) => {
    const seg = { ax, ay, bx, by };
    const reach = plan.dim.r + 2;
    for (let b = Math.floor((Math.min(ay, by) - reach) / BUCKET); b <= Math.floor((Math.max(ay, by) + reach) / BUCKET); b++) {
      if (!map.has(b)) map.set(b, []);
      map.get(b).push(seg);
    }
  };
  for (const poly of region) poly.forEach((p, i) => add(bands, p, poly[(i + 1) % poly.length]));
  return { plan, bands, add };
}

/**
 * Start a run. bits[v] is the value of variable v. `nudges[k]` (mm) is how far
 * slider k is from where it should be. Call step() until `done`.
 */
export function createRun(world, bits, options = {}) {
  const { plan } = world, { dim } = plan;
  const { lean, bounce, friction, floorFriction } = { ...DEFAULT_PHYSICS, ...options.physics };
  const radius = options.radius ?? dim.r;
  const wedges = new Map();
  plan.rows.forEach((row, k) => {
    for (const x of row.switches) {
      const poly = wedgePolygon(row, x, sliderPosition(row, bits[row.variable]), dim, options.nudges?.[k] ?? 0);
      poly.forEach((p, i) => world.add(wedges, p, poly[(i + 1) % poly.length]));
    }
  });
  const tilt = (lean * Math.PI) / 180;
  const pull = G * Math.cos(tilt);
  const drag = Math.min(floorFriction * G * Math.sin(tilt), (2 / 7) * pull);

  const m = {
    x: plan.start + (options.offset ?? 0), y: radius * 0.2, vx: options.vx ?? 0, vy: 0,
    angle: 0, spin: 0, time: 0, radius, done: false, bin: null, hits: 0, impact: 0,
  };
  let deepest = 0, lastProgress = 0;

  const collide = (seg) => {
    const dx = seg.bx - seg.ax, dy = seg.by - seg.ay;
    const t = Math.max(0, Math.min(1, ((m.x - seg.ax) * dx + (m.y - seg.ay) * dy) / (dx * dx + dy * dy)));
    let nx = m.x - seg.ax - t * dx, ny = m.y - seg.ay - t * dy;
    const dist = Math.hypot(nx, ny);
    if (dist >= radius || dist === 0) return;
    nx /= dist; ny /= dist;
    m.x += nx * (radius - dist); m.y += ny * (radius - dist);
    const vn = m.vx * nx + m.vy * ny;
    if (vn >= 0) return;
    // Slow contacts do not bounce, otherwise a resting marble would buzz.
    const jn = -(1 + (vn < -60 ? bounce : 0)) * vn;
    const tx = -ny, ty = nx;
    // Surface speed at the contact, including spin. For a solid sphere, 2/7 of
    // it has to be cancelled to start rolling; friction may not allow it all.
    const slip = m.vx * tx + m.vy * ty - m.spin * radius;
    const jt = Math.max(-friction * jn, Math.min(friction * jn, (-2 / 7) * slip));
    m.vx += jn * nx + jt * tx; m.vy += jn * ny + jt * ty;
    m.spin -= (5 / 2) * (jt / radius);
    if (vn < -60) { m.hits++; m.impact = Math.max(m.impact, -vn); }
  };

  m.step = () => {
    if (m.done) return;
    const speed = Math.hypot(m.vx, m.vy);
    const slow = speed > 0 ? Math.min(1, (drag * STEP) / speed) : 0;
    m.vx -= m.vx * slow;
    m.vy += pull * STEP - m.vy * slow;
    m.x += m.vx * STEP; m.y += m.vy * STEP;
    m.angle += m.spin * STEP;
    m.time += STEP;
    const band = Math.floor(m.y / BUCKET);
    for (const s of world.bands.get(band) ?? []) collide(s);
    for (const s of wedges.get(band) ?? []) collide(s);

    if (m.y > plan.binTop + radius) {
      m.done = true;
      m.bin = plan.bins.reduce((a, b) => (Math.abs(b.x - m.x) < Math.abs(a.x - m.x) ? b : a));
    } else {
      if (m.y > deepest + 1) { deepest = m.y; lastProgress = m.time; }
      if (m.time - lastProgress > 1) m.done = true; // stuck
    }
  };
  return m;
}

export function drop(world, bits, options) {
  const m = createRun(world, bits, options);
  while (!m.done) m.step();
  return m;
}

/** Everything that varies between a careful print and a sloppy one. */
export function randomConditions(random, plan) {
  const between = (a, b) => a + (b - a) * random();
  const play = plan.dim.track - plan.dim.d;
  return {
    offset: between(-play / 2, play / 2) * 0.9,
    vx: between(-40, 40),
    radius: plan.dim.r + between(-0.2, 0.2),
    nudges: plan.rows.map(() => between(-0.6, 0.6)),
    physics: { lean: between(12, 30), bounce: between(0.2, 0.65), friction: between(0.1, 0.5), floorFriction: between(0.1, 0.35) },
  };
}

/**
 * Drop marbles for every possible input under varied conditions and compare
 * where they land with what the program says. Yields after each input.
 */
export function* stressTest(machine, { perInput = 20, seed = 7, rows = null } = {}) {
  const { plan, region, table, variables } = machine;
  const world = createWorld(plan, region), random = rng(seed);
  const result = { runs: 0, correct: 0, wrong: 0, stuck: 0, slowest: 0, failures: [] };
  for (const row of rows ?? table.keys()) {
    const bits = variables.map((_, v) => (row >> v) & 1);
    for (let i = 0; i < perInput; i++) {
      const conditions = i === 0 ? {} : randomConditions(random, plan);
      const m = drop(world, bits, conditions);
      result.runs++;
      result.slowest = Math.max(result.slowest, m.time);
      if (!m.bin) result.stuck++;
      else if (m.bin.label === table[row]) result.correct++;
      else result.wrong++;
      if (m.bin?.label !== table[row]) result.failures.push({ row, bits, conditions, x: m.x, y: m.y, bin: m.bin?.label ?? null });
    }
    yield { ...result, row };
  }
}
