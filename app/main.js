import wasm from 'manifold-3d/manifold.wasm';
import { loadKernel } from '../src/kernel.js';
import { compile } from '../src/compile.js';
import { createWorld, createRun, stressTest } from '../src/sim.js';
import { sliderPosition, wedgePolygon, sliderLength } from '../src/machine.js';
import { engravedLabel } from '../src/geometry.js';
import { printFiles, toZip } from '../src/export.js';
import { EXAMPLES } from '../examples/examples.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const svg = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
};
const path = (polygons) => polygons.map((p) => `M${p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}Z`).join('');
const DROPS = 20;

let kernel, machine, world, bits = [], view = {}, run = null, testing = 0;

const row = () => bits.reduce((n, b, v) => n + (b << v), 0);
const inputValue = (name, r) => machine.variables.reduce((n, v, i) => n + (v.input === name && (r >> i) & 1 ? v.weight : 0), 0);

function build() {
  stopRun(); testing++;
  $('stress').disabled = false;
  try {
    const next = compile(kernel, $('source').value, { marble: Number($('marble').value) });
    const same = machine && next.variables.map((v) => v.label).join() === machine.variables.map((v) => v.label).join();
    machine = next;
    if (!same) bits = machine.variables.map(() => 0);
  } catch (error) {
    // Anything but a mistake in the program is a bug, so let it surface.
    if (error.name !== 'CompileError') throw error;
    $('error').textContent = error.message[0].toUpperCase() + error.message.slice(1) + '.';
    $('source').classList.add('bad'); $('board').classList.add('stale');
    for (const id of ['drop', 'stress', 'download']) $(id).disabled = true;
    return;
  }
  $('error').textContent = ''; $('source').classList.remove('bad'); $('board').classList.remove('stale');
  for (const id of ['drop', 'stress', 'download']) $(id).disabled = false;
  world = createWorld(machine.plan, machine.region);
  $('answer').textContent = ''; $('verdict').textContent = '';
  drawFacts(); drawBoard(); drawInputs(); drawTable(); setBits(bits);
}

function drawFacts() {
  const { search, diagram, plan } = machine, used = plan.rows.filter((r) => r.switches.length).length;
  const facts = [
    ['Width', search.naive.width > diagram.width ? `${diagram.width} lanes, down from ${search.naive.width}` : `${diagram.width} lane${diagram.width === 1 ? '' : 's'}`],
    ['Searched', `${search.tried.toLocaleString()} arrangements`],
    ['Switches', `${diagram.switches} on ${used} slider${used === 1 ? '' : 's'}`],
  ];
  $('facts').replaceChildren(...facts.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  const w = Math.ceil(plan.width), h = Math.ceil(plan.height), slider = Math.ceil(sliderLength(plan));
  const bed = [180, 220, 256, 350].find((b) => Math.max(w, h, slider) <= b);
  $('size').textContent = `Board: ${w} × ${h} mm. ${bed ? `All parts fit a ${bed} mm printer.` : 'Too big for most printers. Try a smaller marble or program.'}`;
}

function drawBoard() {
  const { plan, region, variables, labels } = machine, { dim } = plan;
  const bars = plan.rows.map((r) => {
    if (!r.switches.length) return null;
    const v = variables[r.variable], top = r.forkY + dim.wedge.top - 3, bottom = r.forkY + dim.wedge.bottom + 3, mid = (top + bottom) / 2;
    const end = plan.width + dim.shift + 1, size = Math.min(7, 30 / v.label.length);
    const text = svg('text', { class: 'knobtext', x: end + 11, y: mid + size * 0.35, 'font-size': size });
    text.textContent = v.label;
    const g = svg('g', { class: 'bar' },
      svg('rect', { class: 'rail', x: 10 + dim.shift, y: top, width: end - 10 - dim.shift, height: bottom - top }),
      ...r.switches.map((x) => svg('path', { class: 'wedge', d: path([wedgePolygon(r, x, 0, dim)]) })),
      svg('rect', { class: 'knob', x: end, y: mid - 7.5, width: 22, height: 15, rx: 2 }), text);
    g.addEventListener('click', () => toggle(r.variable));
    return { g, r };
  }).filter(Boolean);
  const bins = plan.bins.map((b) => svg('rect', { class: 'bin', x: b.x - dim.track / 2, y: plan.binTop, width: dim.track, height: dim.bin }));
  const texts = plan.bins.map((b) => {
    const label = engravedLabel(labels[b.label]), size = Math.min(9, (dim.pitch * 1.45) / label.length);
    const t = svg('text', { class: 'label', x: b.x, y: plan.height - dim.marginBottom / 2 + size * 0.35, 'font-size': size });
    t.textContent = label;
    return t;
  });
  const screws = [6, ...plan.rows.map((r) => r.forkY - 4), plan.height - 6].flatMap((y) => [6, plan.width - 6].map((x) => svg('circle', { class: 'screw', cx: x, cy: y, r: 1.7 })));
  const trail = svg('path', { class: 'trail' });
  const marble = svg('g', { visibility: 'hidden' },
    svg('circle', { r: dim.r, fill: 'url(#glass)' }),
    svg('path', { d: `M${-dim.r * 0.75},0 Q0,${-dim.r * 0.55} ${dim.r * 0.75},0 Q0,${dim.r * 0.55} ${-dim.r * 0.75},0`, fill: '#fff', opacity: 0.55 }));
  const glass = svg('radialGradient', { id: 'glass' }, svg('stop', { offset: '0', 'stop-color': '#f06292' }), svg('stop', { offset: '1', 'stop-color': '#9c1146' }));
  const root = svg('svg', { viewBox: `-2 -8 ${plan.width + 2 * dim.shift + 28} ${plan.height + 10}`, role: 'img', 'aria-label': `Marble machine with ${bars.length} sliders and ${bins.length} bins` },
    svg('defs', {}, glass),
    svg('rect', { class: 'plate', width: plan.width, height: plan.height, rx: 2 }), ...screws,
    svg('path', { class: 'channel', d: path(region) }), ...bins, ...texts, trail, ...bars.map((b) => b.g), marble);
  $('board').replaceChildren(root);
  view = { bars, bins, trail, marble };
}

function drawInputs() {
  const { program, variables } = machine;
  view.bits = [];
  $('inputs').replaceChildren(...program.inputs.map(({ name, width }) => {
    const buttons = variables.flatMap((v, i) => (v.input === name ? [i] : [])).map((i) => {
      const b = el('button', { className: 'bit', type: 'button' });
      b.addEventListener('click', () => toggle(i));
      view.bits[i] = b;
      return b;
    });
    const total = el('output');
    (view.totals ??= []).push(() => { total.textContent = width > 1 ? `= ${inputValue(name, row())}` : ''; });
    return el('div', { className: 'input' }, el('b', { textContent: name }), ...buttons, total);
  }));
}

function drawTable() {
  const { program, table, labels, variables } = machine, names = program.inputs.map((i) => i.name);
  const rows = [...table.keys()].sort((a, b) => {
    for (const n of names) { const d = inputValue(n, a) - inputValue(n, b); if (d) return d; }
    return 0;
  });
  view.rows = [];
  $('table').replaceChildren(
    el('thead', {}, el('tr', {}, ...[...names, 'answer', ''].map((t) => el('th', { textContent: t })))),
    el('tbody', {}, ...rows.map((r) => {
      const mark = el('td'), tr = el('tr', {}, ...names.map((n) => el('td', { textContent: inputValue(n, r) })), el('td', { textContent: labels[table[r]] }), mark);
      tr.addEventListener('click', () => { setBits(variables.map((_, v) => (r >> v) & 1)); drop(); });
      view.rows[r] = { tr, mark };
      return tr;
    })));
  view.order = rows;
}

function toggle(i) { setBits(bits.map((b, v) => (v === i ? 1 - b : b))); }

function setBits(next) {
  stopRun();
  bits = next;
  $('answer').textContent = '';
  view.trail.setAttribute('d', '');
  view.bins.forEach((b) => b.classList.remove('hit'));
  view.marble.setAttribute('visibility', 'hidden');
  for (const { g, r } of view.bars) g.style.transform = `translate(${sliderPosition(r, bits[r.variable]) * machine.plan.dim.shift}px)`;
  view.bits.forEach((b, i) => {
    b.textContent = bits[i];
    b.setAttribute('aria-pressed', Boolean(bits[i]));
    b.setAttribute('aria-label', `${machine.variables[i].label}, currently ${bits[i]}`);
  });
  view.totals.forEach((f) => f());
  view.rows.forEach(({ tr }, r) => tr.setAttribute('aria-current', r === row()));
}

function stopRun() { if (run) cancelAnimationFrame(run.frame); run = null; }

function drop() {
  setBits(bits);
  const m = createRun(world, bits, { offset: (Math.random() - 0.5) * 1.2 });
  const current = run = { frame: 0 };
  const trail = [[m.x, m.y]];
  view.marble.setAttribute('visibility', 'visible');
  const draw = () => {
    view.marble.setAttribute('transform', `translate(${m.x.toFixed(2)} ${m.y.toFixed(2)}) rotate(${((m.angle * 180) / Math.PI).toFixed(1)})`);
    view.trail.setAttribute('d', `M${trail.map((p) => p.map((n) => n.toFixed(1)).join()).join('L')}`);
  };
  draw();
  let last = null, owed = 0;
  const tick = (now) => {
    if (run !== current) return;
    // Never catch up by more than a frame or two after a pause.
    owed += last === null ? 0 : (Math.min(now - last, 40) / 1000) * ($('slow').checked ? 0.25 : 1);
    last = now;
    for (; owed > 0 && !m.done; owed -= 1 / 4000) m.step();
    if (Math.hypot(m.x - trail.at(-1)[0], m.y - trail.at(-1)[1]) > 1.5) trail.push([m.x, m.y]);
    if (m.done) { finish(m, trail, draw); return; }
    draw();
    current.frame = requestAnimationFrame(tick);
  };
  // Let the sliders finish moving first.
  current.frame = requestAnimationFrame(() => setTimeout(() => { if (run === current) current.frame = requestAnimationFrame(tick); }, 230));
}

function finish(m, trail, draw) {
  run = null;
  const { plan, table, labels } = machine;
  if (m.bin) {
    m.x = m.bin.x; m.y = plan.binTop + plan.dim.bin - plan.dim.r;
    trail.push([m.x, m.y]);
    view.bins[plan.bins.indexOf(m.bin)].classList.add('hit');
  }
  draw();
  const want = table[row()], ok = m.bin?.label === want;
  $('answer').replaceChildren(!m.bin ? 'The marble got stuck.' : `The marble landed on ${labels[m.bin.label]}. `,
    ...(m.bin ? [el('span', { className: ok ? 'ok' : 'no', textContent: ok ? 'Correct' : `Expected ${labels[want]}` })] : []));
}

function stress() {
  const id = ++testing, test = stressTest(machine, { perInput: DROPS, rows: view.order }), total = machine.table.length;
  let done = 0, before = 0, last;
  view.rows.forEach(({ mark }) => { mark.textContent = ''; });
  $('stress').disabled = true;
  const work = () => {
    if (id !== testing) return;
    const until = performance.now() + 14;
    while (performance.now() < until) {
      const { value, done: finished } = test.next();
      if (finished) {
        $('stress').disabled = false;
        const good = last.correct === last.runs;
        $('verdict').className = good ? 'ok' : 'no';
        $('verdict').textContent = good ? `All ${last.runs.toLocaleString()} drops landed correctly.` : `${last.correct} of ${last.runs} drops landed correctly. ${last.wrong} wrong, ${last.stuck} stuck.`;
        return;
      }
      const passed = value.correct - before;
      before = value.correct; last = value; done++;
      const { mark } = view.rows[value.row];
      mark.textContent = `${passed}/${DROPS}`; mark.className = passed === DROPS ? 'ok' : 'no';
    }
    $('verdict').className = '';
    $('verdict').textContent = `Testing ${done} of ${total} inputs, ${DROPS} drops each…`;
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

$('example').append(...EXAMPLES.map((e) => el('option', { value: e.id, textContent: e.title })));
$('example').addEventListener('change', () => { $('source').value = EXAMPLES.find((e) => e.id === $('example').value).source; build(); });
let typing;
$('source').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(build, 350); });
$('marble').addEventListener('change', build);
$('drop').addEventListener('click', drop);
$('stress').addEventListener('click', stress);
$('download').addEventListener('click', download);

$('source').value = EXAMPLES[0].source;
kernel = await loadKernel({ wasmBinary: wasm });
build();
setBits(machine.variables.map((v) => (v.label === 'a1' || v.label === 'b0' ? 1 : 0)));
