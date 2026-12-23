// 3D physics for marbles rolling through the machine.
//
// A marble is a solid sphere. It collides with the triangles of the real parts,
// with bounce, friction and spin, while the machine leans back. Paddle wheels
// turn when a marble pushes them, and push back.
//
// Marbles never share a track or a wheel, so each one is simulated on its own.
// Positions are x right, y down, z towards the viewer, in mm and seconds.
import { pose } from './machine.js';
import { rng, coveringInputs } from './diagram.js';
import { wheelOf } from './layout.js';

const G = 9810;
const STEP = 1 / 4000;
const CELL = 6;
const STILL = { x: 0 };

/** `inertia` is that of a wheel, for one unit of marble mass and a radius of 1. `drag` slows it down, in rad/s². */
export const DEFAULT_PHYSICS = { lean: 20, bounce: 0.4, friction: 0.3, inertia: 0.08, drag: 25 };

/** Triangles with a lazy grid: a cell lists what a marble centred in it could touch. */
class Triangles {
  constructor({ vertices, triangles }, height, reach) {
    this.reach = reach; this.cells = new Map(); this.bands = new Map();
    const count = triangles.length / 3, d = this.data = new Float64Array(count * 12);
    for (let t = 0; t < count; t++) {
      const o = t * 12;
      for (let c = 0; c < 3; c++) {
        const v = triangles[3 * t + c] * 3;
        d[o + 3 * c] = vertices[v]; d[o + 3 * c + 1] = height - vertices[v + 1]; d[o + 3 * c + 2] = vertices[v + 2];
      }
      const ux = d[o + 3] - d[o], uy = d[o + 4] - d[o + 1], uz = d[o + 5] - d[o + 2], vx = d[o + 6] - d[o], vy = d[o + 7] - d[o + 1], vz = d[o + 8] - d[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
      if (len < 1e-9) continue;
      d[o + 9] = nx / len; d[o + 10] = ny / len; d[o + 11] = nz / len;
      const y0 = Math.min(d[o + 1], d[o + 4], d[o + 7]) - reach, y1 = Math.max(d[o + 1], d[o + 4], d[o + 7]) + reach;
      for (let b = Math.floor(y0 / CELL); b <= Math.floor(y1 / CELL); b++) {
        if (!this.bands.has(b)) this.bands.set(b, []);
        this.bands.get(b).push(o);
      }
    }
  }

  near(x, y, z) {
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL), k = Math.floor(z / CELL);
    const key = ((i + 65536) * 131072 + (j + 65536)) * 131072 + (k + 65536);
    let list = this.cells.get(key);
    if (!list) {
      const cx = (i + 0.5) * CELL, cy = (j + 0.5) * CELL, cz = (k + 0.5) * CELL, far = this.reach + CELL * 0.8661, d = this.data;
      list = (this.bands.get(j) ?? []).filter((o) => {
        const nx = d[o + 9], ny = d[o + 10], nz = d[o + 11];
        if (Math.abs((cx - d[o]) * nx + (cy - d[o + 1]) * ny + (cz - d[o + 2]) * nz) > far) return false;
        // Outside any edge by more than the reach means out of touch.
        for (let e = 0; e < 3; e++) {
          const p = o + 3 * e, q = o + 3 * ((e + 1) % 3);
          const ex = d[q] - d[p], ey = d[q + 1] - d[p + 1], ez = d[q + 2] - d[p + 2];
          const ox = ey * nz - ez * ny, oy = ez * nx - ex * nz, oz = ex * ny - ey * nx, len = Math.hypot(ox, oy, oz);
          if ((cx - d[p]) * ox + (cy - d[p + 1]) * oy + (cz - d[p + 2]) * oz > far * len) return false;
        }
        return true;
      });
      this.cells.set(key, list);
    }
    return list;
  }
}

function put(out, d, o, v, w) {
  for (let i = 0; i < 3; i++) out[i] = d[o + i] + (d[o + 3 + i] - d[o + i]) * v + (d[o + 6 + i] - d[o + i]) * w;
}

// Closest point on triangle o of d to (px, py, pz), written to `out`.
// Ericson, "Real-Time Collision Detection", section 5.1.5.
function closest(d, o, px, py, pz, out) {
  const ax = d[o], ay = d[o + 1], az = d[o + 2];
  const abx = d[o + 3] - ax, aby = d[o + 4] - ay, abz = d[o + 5] - az, acx = d[o + 6] - ax, acy = d[o + 7] - ay, acz = d[o + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return put(out, d, o, 0, 0);
  const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return put(out, d, o, 1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return put(out, d, o, d1 / (d1 - d3), 0);
  const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return put(out, d, o, 0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return put(out, d, o, 0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return put(out, d, o, 1 - w, w); }
  const denom = 1 / (va + vb + vc);
  return put(out, d, o, vb * denom, vc * denom);
}

/** One world for each deck. */
export const createWorld = ({ plans, parts }) => plans.map((plan, deck) => deckWorld(plan, parts.filter((p) => p.deck === deck && !p.handle)));

function deckWorld(plan, parts) {
  const reach = plan.dim.r + 0.5;
  return {
    plan,
    fixed: parts.filter((p) => p.kind === 'board' || p.back).map((p) => new Triangles(p, plan.height, reach)),
    bars: parts.filter((p) => p.slider !== undefined).map((p) => {
      const slider = plan.sliders[p.slider];
      return { slider, index: p.slider, top: slider.top - reach, bottom: slider.bottom + reach, shape: new Triangles(p, plan.height, reach) };
    }),
    wheels: parts.filter((p) => p.kind === 'wheel').map((p) => ({ ...plan.wheels[p.wheel], wheel: p.wheel, shape: new Triangles(p, plan.height, reach) })),
  };
}

/**
 * Start one marble from way in `start` of a deck. bits[v] is the value of
 * variable v. `nudges[k]` (mm) is how far slider k is from where it should be.
 * Call step() until `done`.
 */
export function createRun(world, bits, options = {}) {
  const { plan } = world, start = options.start ?? 0, { dim } = plan, r = options.radius ?? dim.r;
  const { lean, bounce, friction, inertia, drag } = { ...DEFAULT_PHYSICS, ...options.physics };
  const down = G * Math.cos((lean * Math.PI) / 180), into = -G * Math.sin((lean * Math.PI) / 180);
  const bars = world.bars.map((b) => {
    const { x, angle } = pose(b.slider, bits[b.slider.variable], dim), nudge = options.nudges?.[b.index] ?? 0;
    if (b.slider.kind !== 'rod') return { ...b, x: x + nudge };
    // A flap can only be off by not leaning all the way over.
    const toBack = Boolean(bits[b.slider.variable]) !== b.slider.turn, off = (Math.abs(nudge) * 0.13 * dim.d * Math.SQRT2) / dim.flap.swing;
    const real = angle + (toBack ? -off : off);
    return { ...b, x, cos: Math.cos(real), sin: Math.sin(real), axisY: b.slider.axis, axisZ: -dim.mid / 2 };
  });
  const turning = 1 / (inertia * wheelOf(dim).r ** 2), wheels = world.wheels.filter((w) => w.start === start)
    .map((w) => ({ ...w, x: 0, cx: w.x, cy: w.y, angle: (options.wheel ?? 0.3) + 2 * w.wheel, speed: 0 }));
  const m = {
    wheels, start, x: plan.starts[start] + (options.offset ?? 0), y: r * 0.2, z: r + 0.05, vx: options.vx ?? 0, vy: 0, vz: 0,
    wx: 0, wy: 0, wz: 0, time: 0, radius: r, done: false, bin: null, turn: [0, 0, 0, 1],
  };
  const frontOf = (y) => { const t = plan.trays.find((x) => x.end > y) ?? plan.trays.at(-1); return dim.deep - t.layer * dim.back; };
  let deepest = 0, lastProgress = 0;
  const p = [0, 0, 0];

  // Push the marble out along (nx, ny, nz) and apply bounce and friction.
  const hit = (nx, ny, nz, depth, wheel) => {
    // Where the marble touches a wheel, seen from its axle, and how well a push there turns it.
    const ax = wheel ? m.x - nx * r - wheel.cx : 0, ay = wheel ? m.y - ny * r - wheel.cy : 0, arm = ax * ny - ay * nx, give = wheel ? arm * arm * turning : 0;
    const move = depth / (1 + give);
    m.x += nx * move; m.y += ny * move; m.z += nz * move;
    if (wheel) wheel.angle -= move * arm * turning;
    const omega = wheel ? wheel.speed : 0, vn = m.vx * nx + m.vy * ny + m.vz * nz - omega * arm;
    if (vn >= 0) return;
    // Slow contacts do not bounce, otherwise a rolling marble would buzz.
    const push = (-(1 + (vn < -60 ? bounce : 0)) * vn) / (1 + give);
    // Surface velocity at the contact point, including spin.
    let sx = m.vx + omega * ay - vn * nx - r * (m.wy * nz - m.wz * ny);
    let sy = m.vy - omega * ax - vn * ny - r * (m.wz * nx - m.wx * nz);
    let sz = m.vz - vn * nz - r * (m.wx * ny - m.wy * nx);
    const slip = Math.hypot(sx, sy, sz);
    m.vx += push * nx; m.vy += push * ny; m.vz += push * nz;
    if (wheel) wheel.speed -= push * arm * turning;
    if (slip < 1e-9) return;
    const across = wheel ? (ax * sy - ay * sx) / slip : 0;
    // A solid sphere starts rolling once 2/7 of the slip is cancelled;
    // friction may not be strong enough to do that at once.
    const grip = -Math.min(1 / (3.5 + across * across * turning), (friction * push) / slip);
    if (wheel) wheel.speed -= grip * slip * across * turning;
    sx *= grip; sy *= grip; sz *= grip;
    m.vx += sx; m.vy += sy; m.vz += sz;
    const spin = -5 / (2 * r);
    m.wx += spin * (ny * sz - nz * sy); m.wy += spin * (nz * sx - nx * sz); m.wz += spin * (nx * sy - ny * sx);
  };

  m.step = () => {
    if (m.done) return;
    m.vy += down * STEP; m.vz += into * STEP;
    m.x += m.vx * STEP; m.y += m.vy * STEP; m.z += m.vz * STEP;
    m.time += STEP;
    for (const w of wheels) { w.angle += w.speed * STEP; w.speed -= Math.sign(w.speed) * Math.min(Math.abs(w.speed), drag * STEP); }
    for (let round = 0; round < 4; round++) {
      // Deal with the deepest contact first, then look again.
      let deepestHit = 1e-7, nx = 0, ny = 0, nz = 0, turned = null;
      const scan = (shape, { x: shift, cos = 1, sin = 0, axisY = 0, axisZ = 0 }) => {
        // Look at the marble from the part's own position.
        const ry = m.y - axisY, rz = m.z - axisZ, x = m.x - shift, y = axisY + ry * cos - rz * sin, z = axisZ + ry * sin + rz * cos;
        const d = shape.data, list = shape.near(x, y, z);
        for (let i = 0; i < list.length; i++) {
          const o = list[i], plane = (x - d[o]) * d[o + 9] + (y - d[o + 1]) * d[o + 10] + (z - d[o + 2]) * d[o + 11];
          if (Math.abs(plane) >= r - deepestHit) continue; // no deeper than what we have
          closest(d, o, x, y, z, p);
          const dx = x - p[0], dy = y - p[1], dz = z - p[2], dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (r - dist > deepestHit && dist > 1e-9) { deepestHit = r - dist; turned = null; nx = dx / dist; ny = (dy * cos + dz * sin) / dist; nz = (dz * cos - dy * sin) / dist; }
        }
      };
      const scanWheel = (w) => {
        // The same, for a part that turns about an axle pointing at the viewer.
        const cos = Math.cos(w.angle), sin = Math.sin(w.angle), rx = m.x - w.cx, ry = m.y - w.cy, x = w.cx + rx * cos + ry * sin, y = w.cy - rx * sin + ry * cos, d = w.shape.data;
        for (const o of w.shape.near(x, y, m.z)) {
          closest(d, o, x, y, m.z, p);
          const dx = x - p[0], dy = y - p[1], dz = m.z - p[2], dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (r - dist > deepestHit && dist > 1e-9) { deepestHit = r - dist; turned = w; nx = (dx * cos - dy * sin) / dist; ny = (dx * sin + dy * cos) / dist; nz = dz / dist; }
        }
      };
      for (const w of wheels) if (Math.abs(m.y - w.cy) < 3 * r + 4) scanWheel(w);
      for (const s of world.fixed) scan(s, STILL);
      for (const b of bars) if (m.y > b.top && m.y < b.bottom) scan(b.shape, b);
      // The window, or below a fan slider the one further out.
      const glass = plan.trays && m.y > plan.fanTop - 14 ? frontOf(m.y) : dim.deep;
      if (m.z + r - glass > deepestHit) { deepestHit = m.z + r - glass; nx = 0; ny = 0; nz = -1; turned = null; } // front window
      if (deepestHit <= 1e-7) break;
      hit(nx, ny, nz, deepestHit, turned);
    }
    const [a, b, c, w] = m.turn, h = STEP / 2;
    m.turn = [a + h * (m.wx * w + m.wy * c - m.wz * b), b + h * (m.wy * w + m.wz * a - m.wx * c), c + h * (m.wz * w + m.wx * b - m.wy * a), w - h * (m.wx * a + m.wy * b + m.wz * c)];

    const layer = plan.trays ? Math.max(plan.low, Math.min(plan.high, Math.round((r - m.z) / dim.back))) : 0;
    if (m.y > (plan.trays ? plan.trays[layer - plan.low].top : plan.binTop) + r) {
      m.done = true;
      const bins = plan.trays ? plan.bins.filter((b) => b.layer === layer) : plan.bins;
      if (bins.length) m.bin = bins.reduce((best, bin) => (Math.abs(bin.x - m.x) < Math.abs(best.x - m.x) ? bin : best));
    } else {
      if (m.y > deepest + 1) { deepest = m.y; lastProgress = m.time; }
      if (m.time - lastProgress > 1) m.done = true; // stuck
    }
  };
  return m;
}

/** Start all marbles of a machine. `conditions[i]` are the options for marble i. */
export const createRuns = (machine, world, bits, conditions = []) => machine.marbles.map(({ deck, start }, i) => createRun(world[deck], bits, { ...conditions[i], start }));

/** Drop all marbles and wait until they are done. */
export function drop(machine, world, bits, conditions) {
  const runs = createRuns(machine, world, bits, conditions);
  for (const m of runs) while (!m.done) m.step();
  return runs;
}

/** Everything that varies between a careful print and a sloppy one. */
export function randomConditions(random, plan) {
  const between = (a, b) => a + (b - a) * random();
  const play = plan.dim.track - plan.dim.d;
  return {
    offset: between(-play / 2, play / 2) * 0.9,
    vx: between(-40, 40),
    radius: plan.dim.r + between(-0.2, 0.2),
    nudges: plan.sliders.map(() => between(-0.6, 0.6)),
    wheel: between(0, 2 * Math.PI),
    // From a printed wheel and a steel ball to a solid one and a light marble.
    physics: { lean: between(12, 30), bounce: between(0.2, 0.65), friction: between(0.1, 0.5), inertia: between(0.02, 0.2), drag: between(5, 80) },
  };
}

/** Every input if there are few; otherwise enough to use every single track. */
export function testInputs({ diagram, variables }, limit = 256) {
  const n = variables.length;
  if (2 ** n <= limit) return Array.from({ length: 2 ** n }, (_, row) => variables.map((_, v) => (row >> v) & 1));
  return coveringInputs(diagram);
}

/**
 * Drop marbles under varied conditions and compare what they say with what the
 * program says. Yields after every drop. One drop is all marbles of a machine.
 */
export function* stressTest(machine, { perInput = 20, seed = 7, inputs = testInputs(machine), world = createWorld(machine) } = {}) {
  const random = rng(seed), result = { runs: 0, correct: 0, wrong: 0, stuck: 0, slowest: 0, failures: [] };
  for (const [input, bits] of inputs.entries()) {
    const want = machine.answer(bits);
    for (let i = 0; i < perInput; i++) {
      const conditions = i === 0 ? [] : machine.marbles.map(({ deck }) => randomConditions(random, machine.plans[deck])), runs = drop(machine, world, bits, conditions);
      const got = machine.read(runs.map((m) => m.bin)), ok = got === want;
      result.runs++;
      result.slowest = Math.max(result.slowest, ...runs.map((m) => m.time));
      if (ok) result.correct++;
      else {
        const lost = Math.max(0, runs.findIndex((m) => !m.bin)), { x, y, z } = runs[lost];
        if (got === null) result.stuck++; else result.wrong++;
        result.failures.push({ bits, marble: lost, conditions: conditions[lost], x, y, z, bins: runs.map((m) => m.bin?.label ?? null), got, want });
      }
      yield { ...result, input, ok };
    }
  }
}
