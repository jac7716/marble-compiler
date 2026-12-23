// STL and ZIP writers, small enough to need no libraries.
import { buildMachine, controlsOf } from './geometry.js';
import { valueIn } from './machine.js';
import { formulas } from './marbles.js';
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
  const parts = buildMachine(kernel, machine.plans, machine.variables, { check: true, clear: machine.clear });
  const bad = parts.find((p) => p.problems.length);
  if (bad) throw new Error(`part ${bad.name} did not come out as a clean solid: ${bad.problems.join(', ')}`);
  return [
    ...parts.map((p) => ({ name: `${p.name}.stl`, data: toStl({ ...p, vertices: onBed(p) }) })),
    { name: 'ASSEMBLY.txt', data: new TextEncoder().encode(assembly(machine, parts)) },
  ];
}

/** All files for a chain: a folder for every machine, and what to do with them. */
export function chainFiles(kernel, { program, chain, machines }) {
  const folder = (i) => `${i + 1}-${chain.programs[i].name}`;
  return [
    ...machines.flatMap((m, i) => printFiles(kernel, m).map((f) => ({ ...f, name: `${folder(i)}/${f.name}` }))),
    { name: 'STEPS.txt', data: new TextEncoder().encode(steps(program, chain, folder)) },
  ];
}

function steps({ name, inputs }, { steps: list, programs }, folder) {
  const own = new Set(inputs.map((i) => i.name)), last = list.length - 1;
  const source = ({ input, value }) => (value !== undefined ? `${value}` : own.has(input) ? `your ${input}` : `the answer ${input}`);
  return `${name.toUpperCase()}, a chain of ${programs.length} machine${programs.length === 1 ? '' : 's'} used in ${list.length} steps

Print each machine once. Its folder has the parts and how to assemble them.
${programs.map((p, i) => { const n = list.filter((s) => s.machine === i).length; return `  ${folder(i)}   used ${n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`}`; }).join('\n')}

STEPS
A marble cannot move the sliders of the next machine, so you do that: write down
the answer of each step, and set it on the sliders where the next steps need it.
Numbers go on the sliders in binary. For 5, push in the sliders for 4 and 1.
${list.map((s, k) => `
  ${k + 1}. Machine ${folder(s.machine)}
${s.inputs.map((input, i) => (k === last && !s.outputs.length ? `     Set ${source(s.from[i])}.` : `     Set ${input} to ${source(s.from[i])}.`)).join('\n')}
     Drop the marbles. ${k === last ? 'They give the final answer.' : `Write the answer down as ${s.outputs.join(' and ')}.`}`).join('\n')}
`;
}

/** Move a part down onto the print bed. Handles are tall, so they lie on their side. */
function onBed({ vertices, low, handle }) {
  if (!handle) return vertices.map((v, i) => (i % 3 === 2 ? v - low : v));
  let floor = Infinity;
  for (let i = 1; i < vertices.length; i += 3) floor = Math.min(floor, vertices[i]);
  return vertices.map((_, i) => [vertices[i], -vertices[i + 1], vertices[i - 1] - floor][i % 3]);
}

/** How to read the answer off the bins, for machines with several marbles. */
function howToRead(marbles) {
  if (marbles.length < 2) return [];
  if (marbles[0].blank) return ['One of them has the answer. The others land in bins marked "-".'];
  const how = formulas(marbles);
  if (!how.length) return ['Add up the bins they land in.'];
  return ['Every bin starts with the letter or number of its marble, and then has its value:', ...how.map(({ title, sum, base, text }) => `  ${title} = ${sum.replace(/((?:[^+]+\+){5}) /g, '$1\n      ')}${base ? `   (digits in base ${base})` : text ? '   (one character each, _ is a blank)' : ''}`)];
}

function assembly({ plans, plan, marbles, variables, program, answer, width, height, depth, clear }, parts) {
  const { dim } = plan, n = variables.length, controls = controlsOf(plans).map(([{ deck, slider }]) => plans[deck].sliders[slider]), unused = variables.filter((_, v) => !controls.some((s) => s.variable === v));
  const decks = plans.length, many = marbles.length > 1, reading = howToRead(marbles);
  const memory = plan.writers, rods = plan.sliders.some((s) => s.kind === 'rod'), fans = plan.sliders.some((s) => s.kind === 'fan'), middle = 1 - (plan.low ?? 0), layers = plan.trays?.length ?? 2;
  const screws = 2 * (1 + plan.strips.length + (plan.trays ? plan.trays.filter((t) => t.end > t.top).length : decks));
  const sliders = controls.map((s, k) => s.kind === 'rod' ? `  ${k + 1}. ${variables[s.variable].label}: TURN until the knob shows the value   (forward/backward)` : `  ${k + 1}. ${variables[s.variable].label}: push IN for ${valueIn(s)}, pull OUT for ${1 - valueIn(s)}   (${{ depth: 'forward/backward', side: 'left/right', fan: 'which layer of answers' }[s.kind]})`);
  for (const v of unused) sliders.push(`  ${v.label} has no switch: the answer never depends on it`);
  const answers = n > 6 ? ['  Too many to list. Try some in the app.'] : Array.from({ length: 2 ** n }, (_, r) => {
    const bits = variables.map((_, v) => (r >> (n - 1 - v)) & 1);
    return `  ${describeInput(program, variables, bits)}  ->  ${answer(bits)}`;
  });
  return `${program.name.toUpperCase()}, compiled by marble-compiler
Untested in plastic: the design is checked in simulation only. Print the
smallest machine first, and check that a slider moves freely before the rest.

SIZE
  Length ${Math.ceil(width)} mm (side to side), width ${Math.ceil(depth)} mm (front to back),
  height ${Math.ceil(height)} mm. The ends of the sliders and knobs stick out at the sides.

PARTS (mm)
${parts.map((p) => `  ${p.name.padEnd(22)} ${p.size.map((s) => s.toFixed(1)).join(' x ')}`).join('\n')}

You also need
  - ${many ? `${marbles.length} marbles or balls of ${dim.d} mm` : `one ${dim.d} mm marble${memory.length ? ' of glass. A steel ball is too heavy for the memory rods' : ' or ball'}`}
  - ${screws} M3 screws or lengths of M3 rod, up to ${Math.ceil(depth + 4)} mm long, with nuts${fans || decks > 1 ? '\n    (shorter ones where the machine is not as deep)' : ''}

PRINT
  Print everything flat, as exported. Clear filament or a sheet of acrylic
  works best for the window.${clear ? ' Print plate-back in clear filament too: it\n  closes the back, and its raised pads fill the gaps in the board.' : '\n  The back is one solid board, in any filament, and needs no plate.'}
  The left/right sliders have wedges on both faces, so print them with supports.
  The frame of board-front also bridges each
  forward/backward slider: add supports there if your printer sags.${rods ? '\n  Print the rods with supports under the flaps.' : ''}${memory.length ? '\n  Print the memory rods with supports, and their blocks solid (100% infill):\n  the weight tips the rod over. Sand the rod until it turns very easily.' : ''}${fans ? '\n  The purple sliders in the app (which layer of answers) are deep. Print them\n  standing on their closed top face, so the hollows point up.' : ''}

ASSEMBLE
  1. Lay board-front face down. From the back, lay in the thin left/right
     sliders first, so their wedges poke through to the front. Then lay in
     the thick forward/backward sliders, with their end plates outside the
     frame.${rods ? '\n     Lay the rods with flaps in their grooves, flaps through the openings.' : ''}${memory.length ? '\n     Lay each memory rod in its groove, paddles through the small openings and\n     its block outside the frame. Memory-01 goes at the top. If a rod\n     sometimes bounces back, stick a bit of felt or tape on the pegs beside it.' : ''}
${fans ? `     The lower part of this machine has ${layers} layers, numbered from the front.
     Before all this, lay window-lower and layer-1 face down. Stack the pieces up
     to layer-${middle} on it, "a" above "b" above "c", then board-front above those.
     The deep sliders go through the gaps between the lettered pieces.
` : ''}  2. Put board-back on top, with its tracks facing down.${clear ? ' Close it with\n     plate-back, pads towards the board.' : ''}${clear && decks > 1 ? ' Only the last deck has one.' : ''}${fans ? ` Below it, stack
     layer-${middle + 1} to layer-${layers} in order.` : ''}
${decks > 1 ? `     This machine is ${decks} decks deep. Do steps 1 and 2 for each deck, using the
     parts whose names start with deck-1, deck-2 and so on. Then stack them,
     deck 1 in front: the back of each deck closes the one behind it.
` : ''}  3. Turn it over. Add the window, and screw it all together. Do not
     overtighten: every slider${rods || memory.length ? ' and rod' : ''} must move freely.${decks > 1 ? `
     Push the handles over the slider ends, so that one handle moves the
     sliders of all decks.` : ''}
  4. Lean the machine back about 20 degrees from upright.${plan.trays || decks > 1 ? '\n     The bins are set out like stairs, so read them all from the front.' : ''}

USE
  Set each slider all the way in or all the way out, then drop ${many ? `a marble in\n  each of the ${marbles.length} openings at` : 'the marble in at'} the top.${reading.map((line) => `\n  ${line}`).join('')}
  The number on a slider's knob is the value when it is pushed in.${memory.length ? `\n  The marble tips the memory rods on its way. Add up what the blocks say, where 0\n  counts for nothing:\n${memory.map((w) => `    ${w.name}: 0 or ${w.worth}`).join('\n')}\n  Nothing has to be reset. The next marble writes over all of them.` : ''}${rods ? '\n  A square knob shows its value now: turn it a quarter turn to change it.' : ''}
${sliders.join('\n')}

ANSWERS
${answers.join('\n')}
`;
}
