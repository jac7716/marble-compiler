import wasm from 'manifold-3d/manifold.wasm';
import { loadKernel } from '../src/kernel.js';
import { compile } from '../src/compile.js';
import { createWorld, createRun, stressTest, testInputs } from '../src/sim.js';
import { inputValue } from '../src/symbolic.js';
import { depthOf } from '../src/layout.js';
import { printFiles, toZip } from '../src/export.js';
import { EXAMPLES } from '../examples/examples.js';
import { createView } from './view.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
const TALL = 800; // mm; machines above this are easier to watch up close

let kernel, view = null, machine = null, world, bits = [], page = {}, run = null, testing = 0;

let worker = null, showing = '';

/** Find the best arrangement in the background, then build it. */
function build(start) {
  stopRun(); testing++;
  worker?.terminate();
  const source = $('source').value, marble = Number($('marble').value), url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' })), job = new Worker(url);
  URL.revokeObjectURL(url);
  worker = job;
  setReady(false);
  // Most machines are quick, so only mention the wait if there is one.
  const note = setTimeout(() => { if (worker === job) { $('error').textContent = 'Looking for the smallest machine…'; $('error').classList.add('busy'); } }, 400);
  job.onmessage = ({ data }) => {
    clearTimeout(note); job.terminate();
    if (worker !== job) return;
    worker = null;
    $('error').classList.remove('busy');
    $('source').classList.toggle('bad', Boolean(data.error));
    if (data.error) {
      // Anything but a mistake in the program is a bug, so let it surface.
      if (data.error.name !== 'CompileError') throw new Error(data.error.message);
      $('error').textContent = data.error.message[0].toUpperCase() + data.error.message.slice(1) + '.';
      return;
    }
    $('error').textContent = '';
    show(compile(kernel, source, { marble, diagram: data.diagram }), start);
  };
  job.postMessage({ source, marble });
}

function setReady(ok) {
  $('board').classList.toggle('stale', !ok);
  for (const id of ['drop', 'stress', 'download']) $(id).disabled = !ok;
}

function show(next, start) {
  const inputs = next.variables.map((v) => v.label).join();
  if (start || inputs !== showing) bits = next.variables.map((v) => Number(((start?.[v.input] ?? 0) & v.weight) > 0));
  machine = next; showing = inputs;
  setReady(true);
  world = createWorld(machine.plan, machine.parts);
  $('verdict').textContent = '';
  $('follow').checked = machine.plan.height > TALL;
  view?.setMachine(machine);
  drawFacts(); drawInputs(); drawTable(); setBits(bits, true);
}

function drawFacts() {
  const { diagram, plan, parts } = machine, count = (kind) => plan.sliders.filter((s) => s.kind === kind).length;
  const facts = [
    ['Forward/back', [count('depth') && plural(count('depth'), 'slider'), count('rod') && plural(count('rod'), 'turning rod')].filter(Boolean).join(', ')],
    ['Left/right', plural(count('side'), 'slider')],
    ['Width', plural(diagram.width, 'column')],
    ['Plastic', `${Math.round(parts.reduce((sum, p) => sum + p.volume, 0) / 1000).toLocaleString()} cm³ if printed solid`],
    ['Searched', plural(diagram.tried, 'arrangement')],
  ];
  $('rods').hidden = !count('rod');
  $('facts').replaceChildren(...facts.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  const [w, h, d] = [plan.width, plan.height, depthOf(plan.dim)].map(Math.ceil), longest = Math.max(...parts.flatMap((p) => p.size));
  const bed = [180, 220, 256, 350].find((b) => longest <= b);
  $('size').textContent = `${w} × ${h} × ${d} mm, plus the ends of the sliders and knobs. ${bed ? `All parts fit a ${bed} mm printer.` : 'Too long for most home printers: the boards would have to be cut into tiles first.'}`;
}

function drawInputs() {
  const { program, variables } = machine;
  page.bits = []; page.totals = [];
  $('inputs').replaceChildren(...program.inputs.map(({ name, width }) => {
    const own = variables.flatMap((v, i) => (v.input === name ? [i] : [])).sort((a, b) => variables[b].weight - variables[a].weight);
    const buttons = own.map((i) => {
      const b = el('button', { className: `bit ${machine.plan.sliders.find((x) => x.variable === i)?.kind ?? ''}`, type: 'button', title: variables[i].label });
      b.addEventListener('click', () => toggle(i));
      page.bits[i] = b;
      return b;
    });
    const parts = [el('b', { textContent: name }), el('span', { className: 'bits' }, ...buttons)];
    if (width > 1) {
      const max = 2 ** width - 1, box = el('input', { type: 'number', min: 0, max, ariaLabel: `${name}, 0 to ${max}` });
      box.addEventListener('change', () => {
        const value = Math.max(0, Math.min(max, Math.round(Number(box.value) || 0)));
        setBits(bits.map((b, i) => (own.includes(i) ? Number((value & variables[i].weight) > 0) : b)));
      });
      page.totals.push(() => { box.value = inputValue(variables, name, bits); });
      parts.push(el('span', { textContent: '=' }), box);
    }
    return el('div', { className: width > 4 ? 'input wide' : 'input' }, ...parts);
  }));
}

function drawTable() {
  const { program, variables } = machine, names = program.inputs.map((i) => i.name), total = 2 ** variables.length;
  const values = (b) => names.map((n) => inputValue(variables, n, b));
  page.inputs = testInputs(machine).map((b) => [b, values(b)]).sort(([, a], [, b]) => a.reduce((d, v, i) => d || v - b[i], 0)).map(([b]) => b);
  const all = page.inputs.length === total;
  page.drops = Math.max(3, Math.min(20, Math.round(600 / page.inputs.length)));
  $('tabletitle').textContent = all ? 'Every input' : 'Chosen inputs';
  $('coverage').textContent = all ? '' : `There are ${total.toLocaleString()} possible inputs. These ${page.inputs.length} send a marble down every track in the machine.`;
  $('stress').textContent = all ? 'Test every input' : 'Test every track';
  $('table').replaceChildren(
    el('thead', {}, el('tr', {}, ...[...names, 'answer', ''].map((t) => el('th', { textContent: t })))),
    el('tbody', {}, ...(page.rows = page.inputs.map((b) => {
      const mark = el('td'), tr = el('tr', {}, ...values(b).map((v) => el('td', { textContent: v })), el('td', { textContent: machine.answer(b) }), mark);
      tr.addEventListener('click', () => { setBits(b); drop(); });
      return { tr, mark, key: b.join('') };
    })).map((r) => r.tr)));
}

function toggle(i) { setBits(bits.map((b, v) => (v === i ? 1 - b : b))); }

function setBits(next, jump) {
  stopRun();
  bits = next;
  $('answer').textContent = '';
  view?.clear(); view?.setBits(bits, jump);
  page.bits.forEach((b, i) => {
    b.textContent = bits[i];
    b.setAttribute('aria-pressed', Boolean(bits[i]));
    b.setAttribute('aria-label', `${machine.variables[i].label}, currently ${bits[i]}`);
  });
  page.totals.forEach((f) => f());
  page.rows.forEach(({ tr, key }) => tr.setAttribute('aria-current', key === bits.join('')));
}

function stopRun() { if (run) cancelAnimationFrame(run.frame); run = null; }

function drop() {
  setBits(bits);
  const m = createRun(world, bits, { offset: (Math.random() - 0.5) * 1.2 });
  if (!view) { while (!m.done) m.step(); finish(m); return; }
  const current = run = { frame: 0 };
  view.showMarble(m);
  if ($('follow').checked) view.follow();
  let last = null, owed = 0;
  const tick = (now) => {
    if (run !== current) return;
    // Never catch up by more than a frame or two after a pause.
    owed += last === null ? 0 : (Math.min(now - last, 40) / 1000) * ($('slow').checked ? 0.25 : 1);
    last = now;
    for (; owed > 0 && !m.done; owed -= 1 / 4000) m.step();
    if (m.done) { finish(m); return; }
    view.showMarble(m);
    current.frame = requestAnimationFrame(tick);
  };
  // Let the sliders finish moving first.
  current.frame = requestAnimationFrame(() => setTimeout(() => { if (run === current) current.frame = requestAnimationFrame(tick); }, 280));
}

function finish(m) {
  run = null;
  const { plan } = machine, want = machine.answer(bits), ok = m.bin?.label === want;
  if (m.bin) { m.x = m.bin.x; m.y = plan.binTop + plan.dim.bin - m.radius; view?.highlight(plan.bins.indexOf(m.bin)); }
  view?.showMarble(m);
  $('answer').replaceChildren(!m.bin ? 'The marble got stuck.' : `The marble landed on ${m.bin.label}. `,
    ...(m.bin ? [el('span', { className: ok ? 'ok' : 'no', textContent: ok ? 'Correct' : `Expected ${want}` })] : []));
}

function stress() {
  const id = ++testing, { inputs, drops } = page, test = stressTest(machine, { perInput: drops, inputs, world });
  const passed = inputs.map(() => 0);
  let last;
  page.rows.forEach(({ mark }) => { mark.textContent = ''; });
  $('stress').disabled = true;
  const work = () => {
    if (id !== testing) return;
    const until = performance.now() + 14;
    while (performance.now() < until) {
      const { value, done } = test.next();
      if (done) {
        $('stress').disabled = false;
        const good = last.correct === last.runs;
        $('verdict').className = good ? 'ok' : 'no';
        $('verdict').textContent = good ? `All ${last.runs.toLocaleString()} drops landed correctly.` : `${last.correct} of ${last.runs} drops landed correctly. ${last.wrong} wrong, ${last.stuck} stuck.`;
        return;
      }
      last = value;
      passed[value.input] += value.ok;
      if (value.runs % drops === 0) {
        const { mark } = page.rows[value.input];
        mark.textContent = `${passed[value.input]}/${drops}`; mark.className = passed[value.input] === drops ? 'ok' : 'no';
      }
    }
    $('verdict').className = '';
    $('verdict').textContent = `Testing input ${last.input + 1} of ${inputs.length}, ${drops} drops each…`;
    setTimeout(work);
  };
  work();
}

function download() {
  const files = printFiles(kernel, machine), name = `${machine.program.name}-marble-machine`;
  const url = URL.createObjectURL(new Blob([toZip(files.map((f) => ({ ...f, name: `${name}/${f.name}` })))], { type: 'application/zip' }));
  el('a', { href: url, download: `${name}.zip` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function open(id) {
  const example = EXAMPLES.find((e) => e.id === id);
  $('source').value = example.source;
  build(example.start);
}

for (const group of ['Simple', 'Complex', 'Hard']) {
  $('example').append(el('optgroup', { label: group }, ...EXAMPLES.filter((e) => e.group === group).map((e) => el('option', { value: e.id, textContent: e.title }))));
}
$('example').addEventListener('change', () => open($('example').value));
let typing;
$('source').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => build(), 350); });
$('marble').addEventListener('change', () => build());
$('drop').addEventListener('click', drop);
$('stress').addEventListener('click', stress);
$('download').addEventListener('click', download);
$('apart').addEventListener('input', () => view?.pullApart(Number($('apart').value)));
$('apart').addEventListener('change', () => { if (!run) view?.look(); });
for (const button of document.querySelectorAll('[data-look]')) button.addEventListener('click', () => view?.look(button.dataset.look));

try {
  view = createView($('board'), { onSlider: toggle });
} catch {
  $('board').replaceChildren(el('p', { textContent: 'This browser cannot show 3D graphics (WebGL is off). Everything else on this page still works.' }));
}
kernel = await loadKernel({ wasmBinary: wasm });
$('example').value = 'maze';
open('maze');
