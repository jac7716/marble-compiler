// Checks the finished STL bytes on their own terms, without the geometry kernel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKernel } from '../src/kernel.js';
import { compile } from '../src/compile.js';
import { printFiles, toZip } from '../src/export.js';
import { EXAMPLES } from '../examples/examples.js';

const kernel = await loadKernel();

function readStl(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), count = view.getUint32(80, true);
  assert.equal(bytes.length, 84 + count * 50);
  return Array.from({ length: count }, (_, t) => [0, 1, 2].map((v) => [0, 1, 2].map((a) => view.getFloat32(84 + t * 50 + 12 + v * 12 + a * 4, true))));
}

// Parity of surfaces above a point: odd means the point is inside the solid.
const insideSolid = (x, y, z, triangles) => {
  let crossings = 0;
  for (const [a, b, c] of triangles) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-12) continue;
    const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
    const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
    if (u < 0 || v < 0 || u + v > 1) continue;
    if (a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]) > z) crossings++;
  }
  return crossings % 2 === 1;
};

const toTrack = (x, y, points) => Math.min(...points.slice(1).map(([bx, by], i) => {
  const [ax, ay] = points[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}));

const DIGITS = EXAMPLES.find((e) => e.id === 'digits').source;
const cases = ['adder', 'majority', 'lunch', 'multiply', 'nim', 'days', 'gcd', 'maze', 'life', 'times', 'square'].map((id, i) => [id, EXAMPLES.find((e) => e.id === id).source, { clear: i % 3 !== 2, wheels: i % 2 === 0 }]);
cases.push(['stacked decks', DIGITS, { cube: true, wheels: true }], ['stacked decks with a solid back', DIGITS, { cube: true, clear: false }]);

for (const [id, source, options] of cases) {
  test(`${id}: STL files are watertight, with open tracks, solid walls and solid floors`, () => {
    const machine = compile(kernel, source, options), files = printFiles(kernel, machine), { plans } = machine, { dim } = plans[0], stl = (name) => files.find((f) => f.name === `${name}.stl`);
    if (id.startsWith('stacked')) assert.ok(plans.length > 1 && files.some((f) => f.name.startsWith('handle-')));
    assert.equal(files.length, machine.parts.length + 1);
    // A see-through back is a plate of its own. Without it there is nothing extra to print.
    assert.equal(files.some((f) => f.name.includes('plate-back')), options.clear !== false);
    for (const f of files.filter((x) => x.name.endsWith('.stl'))) {
      const edges = new Map(), triangles = readStl(f.data);
      for (const tri of triangles) for (let i = 0; i < 3; i++) { const e = `${tri[i].join()}|${tri[(i + 1) % 3].join()}`; edges.set(e, (edges.get(e) ?? 0) + 1); }
      for (const [edge, n] of edges) assert.equal(edges.get(edge.split('|').reverse().join('|')), n, `${f.name} has an open edge`);
      assert.ok(Math.abs(Math.min(...triangles.flat().map((v) => v[2]))) < 1e-3, `${f.name} does not sit on the print bed`);
    }
    plans.forEach((plan, deck) => { for (const layer of [0, 1]) {
      const prefix = plans.length > 1 ? `deck-${deck + 1}-` : '', board = readStl(stl(`${prefix}board-${layer ? 'back' : 'front'}`).data), plate = layer && stl(`${prefix}plate-back`) ? readStl(stl(`${prefix}plate-back`).data) : null;
      const floor = layer ? dim.floor : dim.mid, tracks = plan.tracks.filter((t) => t.layer === layer), h = dim.track / 2;
      const spaces = [...tracks.map((t) => t.points), ...(plan.runs?.filter((r) => r.layer === layer).map((r) => [[r.x, r.y0], [r.x, r.y1]]) ?? plan.bins.map((b) => [[b.x, plan.binTop - h], [b.x, plan.binTop + dim.bin]])), ...plan.starts.map((x) => [[x, 0], [x, plan.funnel]])];
      const inSlot = (y) => plan.sliders.some((s) => y > s.slot[0] - 0.4 && y < s.slot[1] + 0.4), byWheel = (x, y) => plan.wheels.some((w) => Math.hypot(w.x - x, w.y - y) < 1.9 * dim.d);
      // The floor belongs to the board, or to a pad of the clear plate. There may be a hairline between them.
      const hasFloor = (x, y) => insideSolid(x, plan.height - y, floor / 2, board) || (plate && [0, 0.4].some((d) => insideSolid(x, plan.height - y - d, 1.5 * dim.floor, plate) || insideSolid(x, plan.height - y - d, floor / 2, board)));
      let walls = 0;
      for (const { points } of tracks) {
        points.slice(1).forEach(([bx, by], i) => {
          const [ax, ay] = points[i], len = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / len, ny = (bx - ax) / len;
          for (const t of [0.13, 0.37, 0.61, 0.87]) {
            const x = ax + (bx - ax) * t + 0.011, y = ay + (by - ay) * t;
            assert.ok(!insideSolid(x, plan.height - y, floor + dim.deep / 2, board), `layer ${layer} blocks a track at ${x}, ${y}`);
            if (!inSlot(y)) assert.ok(hasFloor(x, y), `layer ${layer} has no floor at ${x}, ${y}`);
            for (const side of [-1, 1]) {
              const wx = x + side * nx * (h + 0.8), wy = y + side * ny * (h + 0.8);
              if (inSlot(wy) || (!layer && byWheel(wx, wy)) || spaces.some((p) => toTrack(wx, wy, p) < h + 0.4)) continue;
              walls++;
              assert.ok(insideSolid(wx, plan.height - wy, floor + dim.deep / 2, board), `layer ${layer} has no wall at ${wx}, ${wy}`);
            }
          }
        });
      }
      assert.ok(walls > 10);
    } });
  });
}

test('the ZIP has a valid directory', () => {
  const zip = toZip([{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'b.txt', data: new Uint8Array(3) }]);
  const v = new DataView(zip.buffer), end = zip.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50);
  assert.equal(v.getUint16(end + 10, true), 2);
  const directory = v.getUint32(end + 16, true);
  assert.equal(v.getUint32(directory, true), 0x02014b50);
  assert.equal(v.getUint32(directory + 16, true), 0x3610a686); // known CRC-32 of "hello"
});
