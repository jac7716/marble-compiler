// Checks the finished STL bytes on their own terms, without the geometry kernel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKernel } from '../src/kernel.js';
import { compile } from '../src/compile.js';
import { printFiles, toZip } from '../src/export.js';
import { THICKNESS } from '../src/geometry.js';
import { EXAMPLES } from '../examples/examples.js';

const kernel = await loadKernel();

function readStl(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), count = view.getUint32(80, true);
  assert.equal(bytes.length, 84 + count * 50);
  return Array.from({ length: count }, (_, t) => [0, 1, 2].map((v) => [0, 1, 2].map((a) => view.getFloat32(84 + t * 50 + 12 + v * 12 + a * 4, true))));
}

const insidePolygons = (x, y, polygons) => {
  let inside = false;
  for (const poly of polygons) {
    poly.forEach(([ax, ay], i) => {
      const [bx, by] = poly[(i + 1) % poly.length];
      if ((ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside;
    });
  }
  return inside;
};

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

for (const { id, source } of EXAMPLES) {
  test(`${id}: STL files are watertight and match the simulated shape`, () => {
    const machine = compile(kernel, source), files = printFiles(kernel, machine);
    for (const f of files.filter((x) => x.name.endsWith('.stl'))) {
      const edges = new Map();
      for (const tri of readStl(f.data)) {
        for (let i = 0; i < 3; i++) {
          const a = tri[i].join(), b = tri[(i + 1) % 3].join();
          edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
        }
      }
      for (const [edge, n] of edges) {
        assert.equal(edges.get(edge.split('|').reverse().join('|')), n, `${f.name} has an open edge`);
      }
    }
    // Where the simulator has a channel the board must be empty, and vice versa.
    const board = readStl(files[0].data), { plan, region } = machine;
    const z = THICKNESS.barSlot + THICKNESS.floor + plan.dim.track / 2;
    let channel = 0;
    for (let i = 0; i < 1500; i++) {
      const x = 12.013 + ((i * 0.6180339887) % 1) * (plan.width - 24), y = 0.017 + ((i * 0.7548776662) % 1) * (plan.binTop + plan.dim.bin - 0.05);
      const open = insidePolygons(x, y, region);
      channel += open;
      assert.equal(insideSolid(x, plan.height - y, z, board), !open, `mismatch at ${x}, ${y}`);
    }
    assert.ok(channel > 100);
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
