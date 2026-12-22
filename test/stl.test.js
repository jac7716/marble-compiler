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

for (const [id, shape] of [['adder', 'flat'], ['majority', 'flat'], ['lunch', 'flat'], ['fulladder', 'flat'], ['multiply', 'flat'], ['parity', 'deep'], ['nim', 'deep'], ['days', 'deep'], ['gcd', 'deep']]) {
  test(`${id}, ${shape}: STL files are watertight, with open tracks and solid walls`, () => {
    const machine = compile(kernel, EXAMPLES.find((e) => e.id === id).source, { shape }), files = printFiles(kernel, machine), { plan } = machine, { dim } = plan;
    assert.equal(files.filter((f) => f.name.startsWith('board')).length, plan.layers);
    for (const f of files.filter((x) => x.name.endsWith('.stl'))) {
      const edges = new Map(), triangles = readStl(f.data);
      for (const tri of triangles) for (let i = 0; i < 3; i++) { const e = `${tri[i].join()}|${tri[(i + 1) % 3].join()}`; edges.set(e, (edges.get(e) ?? 0) + 1); }
      for (const [edge, n] of edges) assert.equal(edges.get(edge.split('|').reverse().join('|')), n, `${f.name} has an open edge`);
      assert.ok(Math.abs(Math.min(...triangles.flat().map((v) => v[2]))) < 1e-3, `${f.name} does not sit on the print bed`);
    }
    for (let layer = 0; layer < plan.layers; layer++) {
      const board = readStl(files[layer].data), paths = plan.tracks.map((t) => (layer ? (t.layer === layer ? t.back : []) : t.front)).filter((p) => p.length);
      const z = dim.board.floor + (layer ? 0 : dim.board.slot) + dim.track / 2 + 0.013;
      // The middle of every track is open.
      for (const path of paths) {
        path.slice(1).forEach(([bx, by], i) => {
          const [ax, ay] = path[i];
          for (const t of [0.21, 0.52, 0.83]) assert.ok(!insideSolid(ax + (bx - ax) * t + 0.011, plan.height - (ay + (by - ay) * t), z, board), `board ${layer + 1} blocks a track at ${ax}, ${ay}`);
        });
      }
      // Anywhere clear of tracks, ramps, bins and the funnel is solid.
      let solid = 0;
      for (let i = 0; i < 500; i++) {
        const x = 12.013 + ((i * 0.6180339887) % 1) * (plan.width - 24), y = dim.funnel + 1 + ((i * 0.7548776662) % 1) * (plan.binTop - dim.funnel - 2);
        const clear = paths.every((p) => toTrack(x, y, p) > dim.track / 2 + 0.3)
          && plan.ramps.every((r) => Math.abs(x - r.x) > dim.track / 2 + 0.3 || y < r.y - dim.setBack - 0.3 || y > r.y + r.depth + dim.setBack + dim.track + 0.3);
        if (!clear) continue;
        solid++;
        assert.ok(insideSolid(x, plan.height - y, z, board), `board ${layer + 1} has a hole at ${x}, ${y}`);
      }
      assert.ok(solid > 30);
    }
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
