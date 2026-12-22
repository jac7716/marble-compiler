// STL and ZIP writers, small enough to need no libraries.
import { buildParts } from './geometry.js';
import { valueIn } from './machine.js';
import { depthOf } from './layout.js';
import { describeInput } from './symbolic.js';

/** Binary STL. Units are millimetres, as slicers expect. */
export function toStl({ vertices, triangles }) {
  const count = triangles.length / 3;
  const view = new DataView(new ArrayBuffer(84 + count * 50));
  view.setUint32(80, count, true);
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [0, 1, 2].map((i) => vertices.subarray(triangles[3 * t + i] * 3, triangles[3 * t + i] * 3 + 3));
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    [...n.map((x) => x / len), ...a, ...b, ...c].forEach((x, i) => view.setFloat32(84 + t * 50 + i * 4, x, true));
  }
  return new Uint8Array(view.buffer);
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** An uncompressed ZIP archive of { name, data } files. */
export function toZip(files) {
  const chunks = [], directory = [];
  let offset = 0;
  const push = (list, size, fields, ...rest) => {
    const v = new DataView(new ArrayBuffer(size));
    let at = 0;
    for (const [bytes, value] of fields) { bytes === 4 ? v.setUint32(at, value, true) : v.setUint16(at, value, true); at += bytes; }
    list.push(new Uint8Array(v.buffer), ...rest);
  };
  for (const file of files) {
    const name = new TextEncoder().encode(file.name), data = file.data, crc = crc32(data), date = 0x21; // 1 Jan 1980
    const common = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, date], [4, crc], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    push(chunks, 30, [[4, 0x04034b50], ...common], name, data);
    push(directory, 46, [[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]], name);
    offset += 30 + name.length + data.length;
  }
  const size = directory.reduce((n, c) => n + c.length, 0);
  push(directory, 22, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
  const all = [...chunks, ...directory], out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const c of all) { out.set(c, at); at += c.length; }
  return out;
}

/** All files needed to make a machine: one STL per part, plus instructions. */
export function printFiles(kernel, machine) {
  const parts = buildParts(kernel, machine.plan, machine.variables, { check: true });
  const bad = parts.find((p) => p.problems.length);
  if (bad) throw new Error(`part ${bad.name} did not come out as a clean solid: ${bad.problems.join(', ')}`);
  return [
    ...parts.map((p) => ({ name: `${p.name}.stl`, data: toStl({ ...p, vertices: p.vertices.map((v, i) => (i % 3 === 2 ? v - p.low : v)) }) })),
    { name: 'ASSEMBLY.txt', data: new TextEncoder().encode(assembly(machine, parts)) },
  ];
}

function assembly({ plan, variables, program, answer }, parts) {
  const { dim } = plan, n = variables.length, depth = depthOf(dim), unused = variables.filter((_, v) => !plan.sliders.some((s) => s.variable === v));
  const rods = plan.sliders.some((s) => s.kind === 'rod');
  const sliders = plan.sliders.map((s, k) => s.kind === 'rod' ? `  ${k + 1}. ${variables[s.variable].label}: TURN until the knob shows the value   (forward/backward)` : `  ${k + 1}. ${variables[s.variable].label}: push IN for ${valueIn(s)}, pull OUT for ${1 - valueIn(s)}   (${s.kind === 'depth' ? 'forward/backward' : 'left/right'})`);
  for (const v of unused) sliders.push(`  ${v.label} has no switch: the answer never depends on it`);
  const answers = n > 6 ? ['  Too many to list. Try some in the app.'] : Array.from({ length: 2 ** n }, (_, r) => {
    const bits = variables.map((_, v) => (r >> (n - 1 - v)) & 1);
    return `  ${describeInput(program, variables, bits)}  ->  ${answer(bits)}`;
  });
  return `${program.name.toUpperCase()}, compiled by marble-compiler
Untested in plastic: the design is checked in simulation only. Print the
smallest machine first, and check that a slider moves freely before the rest.

PARTS (mm)
${parts.map((p) => `  ${p.name.padEnd(22)} ${p.size.map((s) => s.toFixed(1)).join(' x ')}`).join('\n')}

You also need
  - one ${dim.d} mm marble or ball
  - ${2 * (2 + plan.strips.length)} M3 screws or lengths of M3 rod, at least ${Math.ceil(depth + 4)} mm long, with nuts

PRINT
  Print everything flat, as exported. Clear filament or a sheet of acrylic
  works best for the window. The left/right sliders have wedges on both faces,
  so print them with supports. The frame of board-front also bridges each
  forward/backward slider: add supports there if your printer sags.${rods ? '\n  Print the rods with supports under the flaps.' : ''}

ASSEMBLE
  1. Lay board-front face down. From the back, lay in the thin left/right
     sliders first, so their wedges poke through to the front. Then lay in
     the thick forward/backward sliders, with their end plates outside the
     frame.${rods ? '\n     Lay the rods with flaps in their grooves, flaps through the openings.' : ''}
  2. Put board-back on top, with its tracks facing down.
  3. Turn it over, add the window, and screw it all together. Do not
     overtighten: every slider${rods ? ' and rod' : ''} must move freely.
  4. Lean the machine back about 20 degrees from upright.

USE
  Set each slider all the way in or all the way out, then drop the marble in
  the top. The number on a slider's knob is the value when it is pushed in.${rods ? '\n  A square knob shows its value now: turn it a quarter turn to change it.' : ''}
${sliders.join('\n')}

ANSWERS
${answers.join('\n')}
`;
}
