import wasm from 'manifold-3d/manifold.wasm';
import { parse, bitVariables, bitOf } from '../src/lang.js';
import { compileAll, valuesOf } from '../src/chain.js';
import { explain } from '../src/marbles.js';
import { createWorld, createRuns, stressTest, testInputs } from '../src/sim.js';
import { inputValue, inputText, spell } from '../src/symbolic.js';
import { controlsOf } from '../src/geometry.js';
import { toZip } from '../src/export.js';
import { EXAMPLES } from '../examples/examples.js';
import { createView } from './view.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
/** How many times rods were tipped in simulation without a failure, so a failure is very likely rarer than 3 in this many. */
const RODS_TESTED = 130_000;
const TALL = 800; // mm; machines above this are easier to watch up close

let typing;
let view = null, machine = null, world, bits = [], page = {}, run = null, testing = 0;
// `all` is what the program became: one machine, or a chain. `machine` is the one
// that is shown, for step `at` of the chain. `whole` has the inputs of the program.
let all = null, at = 0, whole = null, worlds = new Map(), said = [];
/** What each rod that remembers says now. It keeps that until the next marble. */
let memory = [];
/** How the sliders of the shown machine are set. In a chain, that follows from the steps before it. */
const settings = () => (all.chain ? page.steps[at].bits : bits);

let built = null, worker = null, showing = '', wrongLine = 0, wrongCol = 0;

/** What the switches on the page say about the machine to build. */
const options = () => ({ marble: Number($('marble').value), cube: $('cube').checked, fast: $('fast').checked, memory: $('memory').checked, clear: $('clear').checked, build: $('build').value });

/** Ask a worker for something. Calls `done` with its answer and `stage` when it gets to the next part of the work. */
function hire(request, done, stage) {
  const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' })), job = new Worker(url);
  URL.revokeObjectURL(url);
  job.onmessage = ({ data }) => { if (data.stage) stage?.(data.stage); else { job.terminate(); done(data); } };
  job.onerror = (e) => { job.terminate(); done({ error: { name: 'Error', message: e.message } }); };
  job.postMessage({ ...request, wasm });
  return job;
}

/** Find the best arrangement and build it, in the background. With `designs` there is no need to search again. */
function build(start, designs) {
  stopRun(); testing++;
  worker?.terminate();
  const source = $('source').value, set = options();
  setReady(false);
  // Most machines are quick, so only mention the wait if there is one.
  const began = Date.now();
  let building = Boolean(designs);
  const note = setInterval(() => {
    const seconds = Math.round((Date.now() - began) / 1000);
    if (worker !== job) { clearInterval(note); return; }
    $('busy').textContent = building ? `Building the parts… ${seconds < 8 ? '' : `${seconds} s`}` : `Looking for the ${set.fast ? 'fastest' : set.cube ? 'most compact' : 'smallest'} machine…${seconds < 8 ? '' : ` ${seconds} s. Big programs can take minutes. Edit the program to stop.`}`;
  }, 400);
  const job = worker = hire({ source, options: set, designs }, (data) => {
    clearInterval(note);
    if (worker !== job) return;
    worker = null;
    $('busy').textContent = '';
    showError(data.error);
    if (data.error) return;
    show(compileAll(null, source, { ...set, ...data }), start);
    built = { source, options: set, designs: data.designs };
  }, () => { building = true; });
}

/** Say what is wrong with the program and where, or clear the message. */
function showError(error) {
  const box = $('source');
  box.classList.toggle('bad', Boolean(error));
  box.setAttribute('aria-invalid', Boolean(error));
  $('error').textContent = '';
  wrongLine = 0;
  if (error) {
    // Anything but a mistake in the program is a bug in the compiler.
    if (error.name !== 'CompileError') { $('error').textContent = 'The compiler crashed. That is its fault, not your program\u2019s.'; console.error(error.message); }
    else {
      const [, line, col, message] = /^line (\d+), column (\d+): (.*)$/s.exec(error.message) ?? [, 0, 0, error.message];
      wrongLine = Number(line); wrongCol = Number(col);
      $('error').textContent = `${message[0].toUpperCase()}${message.slice(1)}.`;
    }
  }
  $('goto').hidden = !wrongLine;
  $('goto').textContent = `Go to line ${wrongLine}`;
  drawLines();
}

function drawLines() {
  $('lines').firstElementChild.replaceChildren(...$('source').value.split('\n').flatMap((_, i) => [i + 1 === wrongLine ? el('b', { textContent: i + 1 }) : i + 1, '\n']));
  $('lines').scrollTop = $('source').scrollTop;
}

function setReady(ok) {
  $('board').classList.toggle('stale', !ok);
  for (const id of ['drop', 'stress', 'download']) $(id).disabled = !ok;
}

function show(result, start) {
  all = result; at = 0; worlds = new Map(); said = [];
  // In a chain, the inputs are those of the program, not of its first machine.
  const next = whole = all.chain ? { program: all.program, variables: bitVariables(all.program) } : all.machines[0];
  const inputs = next.variables.map((v) => v.label).join();
  // An example can start with a list or a text, which is an input for every item.
  if (start) for (const g of next.program.groups) if (start[g.name] !== undefined) start = { ...start, ...(g.text ? spell(g, start[g.name]) : Object.fromEntries(g.items.map((n, i) => [n, start[g.name][i]]))) };
  if (start || inputs !== showing) bits = next.variables.map((v) => bitOf(start?.[v.input] ?? 0, v.bit));
  showing = inputs; machine = null;
  $('warning').hidden = !all.warning; $('warning').textContent = all.warning ?? '';
  $('buildas').hidden = !all.program.machines.length;
  setReady(true);
  drawInputs(); showStep(0, true);
}

/** Show the machine for a step. Without a chain there is only one. */
function showStep(step, jump) {
  at = step;
  if (all.chain) page.steps = all.follow(valuesOf(whole.program, whole.variables, bits));
  const next = all.machines[all.chain?.steps[at].machine ?? 0];
  if (next === machine) { setBits(bits, jump); return; }
  machine = next; testing++;
  if (!worlds.has(machine)) worlds.set(machine, createWorld(machine));
  world = worlds.get(machine); memory = [];
  $('stress').disabled = false;
  $('verdict').textContent = '';
  $('follow').checked = machine.height > TALL;
  $('answer').className = machine.marbles.length > 1 ? 'many' : '';
  $('followtext').textContent = machine.marbles.length > 1 ? 'Follow the marbles' : 'Follow the marble';
  $('boldtext').textContent = machine.marbles.length > 1 ? 'Highlight the marbles' : 'Highlight the marble';
  $('drop').textContent = all.chain ? 'Run the chain' : machine.marbles.length > 1 ? `Drop ${machine.marbles.length} marbles` : 'Drop marble';
  view?.setMachine(machine);
  drawFacts(); drawTable(); setBits(bits, true);
}

/** The steps of a chain, with what each one said. */
function drawSteps() {
  const { chain, designs } = all;
  $('steps').hidden = $('stepnote').hidden = !chain;
  if (!chain) return;
  $('steps').replaceChildren(...page.steps.map((s, k) => {
    const b = el('button', { type: 'button', title: s.call }, el('b', { textContent: k + 1 }), `${s.program.name}(${Object.values(s.values).join(', ')})${said[k] === undefined ? '' : ` = ${said[k]}`}`);
    b.setAttribute('aria-pressed', k === at);
    b.addEventListener('click', () => { stopRun(); showStep(k); });
    return b;
  }));
  const litres = (v) => `${Math.round(v / 1e6).toLocaleString()} litres`, { one, chain: size } = designs.sizes, uses = chain.steps.filter((s) => s.machine === chain.steps[at].machine).length;
  $('stepnote').textContent = `${chain.programs.length === 1 ? 'One machine' : `${chain.programs.length} machines`}, ${chain.steps.length} steps. This one is used ${uses === 1 ? 'once' : uses === 2 ? 'twice' : `${uses} times`}. Read each answer and set it on the next machine. ${$('build').value !== 'auto' ? '' : one === null ? 'One machine for everything would not fit.' : $('cube').checked ? 'One machine for everything would be far bigger.' : `One machine would be ${litres(one)}; these are ${litres(size)} together.`}`;
}

function drawFacts() {
  const { diagram, plans, parts, marbles, width, height, depth } = machine, controls = controlsOf(plans).map(([{ deck, slider }]) => plans[deck].sliders[slider]), count = (kind) => controls.filter((s) => s.kind === kind).length, base = marbles.find((m) => m.base)?.base;
  const bins = plans.reduce((n, p) => n + p.bins.length, 0), layers = plans.length > 1 ? 2 * plans.length : plans[0].trays?.length ?? 2;
  const mm = (v) => `${Math.ceil(v).toLocaleString()} mm`;
  $('dimensions').replaceChildren(...[['Length', 'side to side', width], ['Width', 'front to back', depth], ['Height', 'top to bottom', height]].flatMap(([name, what, v]) => [el('dt', {}, name, el('small', { textContent: what })), el('dd', { textContent: mm(v) })]));
  const facts = [
    ...(all.chain ? [['Machine', machine.program.name]] : []),
    ...(marbles.length > 1 ? [['Marbles', `${marbles.length}, all at once`]] : []),
    ...(base ? [['Digits', `base ${base}, one per marble`]] : []),
    ['Layers', plans.length > 1 ? `${layers}, in ${plans.length} decks` : `${layers}`],
    ...(count('depth') + count('rod') ? [['Front/back', [count('depth') && plural(count('depth'), 'slider'), count('rod') && plural(count('rod'), 'turning rod')].filter(Boolean).join(', ')]] : []),
    ...(count('side') ? [['Left/right', plural(count('side'), 'slider')]] : []),
    ...(count('fan') ? [['Fan out', plural(count('fan'), 'slider')]] : []),
    ...(diagram.memory ? [['Memory', plural(plans[0].writers.length, 'rod')]] : [['Answers', plural(bins, 'bin')]]),
    ['Fall time', `about ${machine.seconds.toFixed(1)} s`],
    ['Plastic', `${Math.round(parts.reduce((sum, p) => sum + p.volume, 0) / 1000).toLocaleString()} cm³ if solid`],
    ['Layouts tried', diagram.tried.toLocaleString()],
  ];
  $('memorynote').textContent = !$('memory').checked ? 'Off: every answer needs its own bin, so big numbers make very big machines.'
    : diagram.memory ? `The marble tips rods on its way down to write the answer in binary, so there is no bin for every answer. It is much smaller, but one bad rod spoils the answer: in simulation, fewer than 1 drop in ${Number((RODS_TESTED / 3 / plans[0].writers.length).toPrecision(1)).toLocaleString()} here. Use a glass marble; steel throws the rods too hard.`
      : machine.plan.dim.d < 16 ? 'Not used here: they need marbles of 16 mm or more.'
      : `Not used here: they would not make this machine ${$('fast').checked ? 'faster' : $('cube').checked ? 'more like a cube' : 'much smaller'}, and bins are more reliable.`;
  $('depths').hidden = !count('depth'); $('sides').hidden = !count('side'); $('memories').hidden = !diagram.memory; $('rods').hidden = !count('rod'); $('fans').hidden = !count('fan');
  $('facts').replaceChildren(...facts.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  const longest = Math.max(...parts.flatMap((p) => p.size)), bed = [180, 220, 256, 350].find((b) => longest <= b);
  $('size').textContent = `${bed ? `All parts fit a ${bed} mm printer. ` : ''}Designs haven't been printed out yet, only simulated, so start out with something small.`;
}

function drawInputs() {
  const { program, variables } = whole;
  page.bits = []; page.totals = [];
  const texts = new Map(program.groups.filter((g) => g.text).map((g) => [g.items[0], g]));
  $('inputs').replaceChildren(...program.inputs.map(({ name, width, text }) => {
    const letter = () => inputText({ items: [name] }, variables, bits) || '_';
    const own = variables.flatMap((v, i) => (v.input === name ? [i] : [])).sort((a, b) => variables[b].weight - variables[a].weight);
    const buttons = own.map((i) => {
      const b = el('button', { className: `bit ${all.chain ? '' : machine0().plan.sliders.find((x) => x.variable === i)?.kind ?? ''}`, type: 'button', title: variables[i].label });
      b.addEventListener('click', () => toggle(i));
      page.bits[i] = b;
      return b;
    });
    const parts = [el('b', { textContent: name }), el('span', { className: 'bits' }, ...buttons)];
    if (text) { const shown = el('span', { className: 'letter' }); page.totals.push(() => { shown.textContent = `= ${letter()}`; }); parts.push(shown); }
    else if (width > 1) {
      // Numbers over 52 bits are too long for a number box.
      const long = width > 52, max = long ? 2n ** BigInt(width) - 1n : 2 ** width - 1, box = el('input', { type: long ? 'text' : 'number', inputMode: 'numeric', ariaLabel: `${name}, 0 to ${max}` });
      if (long) box.style.width = `${Math.min(34, String(max).length + 3)}ch`; else Object.assign(box, { min: 0, max });
      box.addEventListener('change', () => {
        const digits = box.value.replace(/\D/g, '') || '0', value = !long ? Math.max(0, Math.min(max, Math.round(Number(box.value) || 0))) : BigInt(digits) > max ? max : BigInt(digits);
        setBits(bits.map((b, i) => (own.includes(i) ? bitOf(value, variables[i].bit) : b)));
      });
      page.totals.push(() => { box.value = inputValue(variables, name, bits); });
      parts.push(el('span', { textContent: '=' }), box);
    }
    const row = el('div', { className: width > 4 && !text ? 'input wide' : 'input' }, ...parts), group = texts.get(name);
    if (!group) return [row];
    // One box to type the whole text in, above the sliders for its characters.
    const box = el('input', { type: 'text', className: 'text', maxLength: group.items.length, spellcheck: false, autocomplete: 'off', ariaLabel: `${group.name}, up to ${group.items.length} characters` });
    box.addEventListener('input', () => {
      const values = spell(group, box.value);
      setBits(variables.map((v, i) => (v.input in values ? Number(Math.floor(values[v.input] / v.weight) % 2 > 0) : bits[i])));
    });
    page.totals.push(() => { const now = inputText(group, variables, bits); if (document.activeElement !== box || spellsOther(group, box.value, now)) box.value = now; });
    return [el('div', { className: 'input wide' }, el('b', { textContent: group.name }), box), row];
  }).flat());
}

const machine0 = () => all.machines[0];

/** Whether what is typed in a box is a different text from the one on the sliders. */
const spellsOther = (group, typed, now) => inputText(group, whole.variables, whole.variables.map((v) => Math.floor(spell(group, typed)[v.input] / v.weight) % 2 || 0)) !== now;

function drawTable() {
  const { program, variables } = machine, total = 2 ** variables.length;
  // A list or a text has one column.
  const single = program.inputs.filter((i) => !i.group).map((i) => i.name), names = [...single, ...program.groups.map((g) => g.name)];
  const values = (b) => single.map((n) => inputValue(variables, n, b));
  const cells = (b) => [...values(b), ...program.groups.map((g) => (g.text ? inputText(g, variables, b) || '_' : g.items.map((n) => inputValue(variables, n, b)).join(' ')))];
  page.inputs = testInputs(machine).map((b) => [b, values(b)]).sort(([, a], [, b]) => a.reduce((d, v, i) => d || (v < b[i] ? -1 : +(v > b[i])), 0)).map(([b]) => b);
  const all = page.inputs.length === total;
  page.drops = Math.max(3, Math.min(20, Math.round(600 / page.inputs.length)));
  $('tabletitle').textContent = all ? 'Every input' : 'Chosen inputs';
  $('coverage').textContent = all ? '' : `There are ${variables.length > 53 ? `about 10^${Math.floor(variables.length * Math.log10(2))}` : total.toLocaleString()} inputs. These ${page.inputs.length} use every track in the machine.`;
  $('stress').textContent = all ? 'Test every input' : 'Test every track';
  $('table').replaceChildren(
    el('thead', {}, el('tr', {}, ...[...names, 'answer', ''].map((t) => el('th', { textContent: t })))),
    el('tbody', { className: all.chain ? 'fixed' : '' }, ...(page.rows = page.inputs.map((b) => {
      const mark = el('td'), tr = el('tr', {}, ...cells(b).map((v) => el('td', { textContent: v })), el('td', { textContent: machine.answer(b) }), mark);
      // In a chain, the inputs of one machine come from the steps before it.
      if (!all.chain) tr.addEventListener('click', () => { setBits(b); drop(); });
      return { tr, mark, key: b.join('') };
    })).map((r) => r.tr)));
}

/** Someone clicked a slider on the machine. In a chain, only the program's own inputs can change. */
function flip(i) {
  if (!all.chain) { toggle(i); return; }
  const { input, weight } = machine.variables[i], s = page.steps[at], from = s.from[s.inputs.indexOf(input)].input, v = whole.variables.findIndex((x) => x.input === from && x.weight === weight);
  if (v >= 0) toggle(v);
}

function toggle(i) { setBits(bits.map((b, v) => (v === i ? 1 - b : b))); }

function setBits(next, jump) {
  stopRun();
  if (next !== bits) said = [];
  bits = next;
  if (all.chain) page.steps = all.follow(valuesOf(whole.program, whole.variables, bits));
  const now = settings();
  $('answer').textContent = '';
  drawSteps();
  view?.clear(); view?.setBits(now, jump);
  page.bits.forEach((b, i) => {
    b.textContent = bits[i];
    b.setAttribute('aria-pressed', Boolean(bits[i]));
    b.setAttribute('aria-label', `${whole.variables[i].label}, currently ${bits[i]}`);
  });
  page.totals.forEach((f) => f());
  page.rows.forEach(({ tr, key }) => tr.setAttribute('aria-current', key === now.join('')));
}

/** Each marble with its colour, and what it says. */
function marks(runs) {
  const { marbles } = machine;
  if (marbles.length < 2) return [];
  return [el('span', { className: 'said' }, ...runs.map((m, i) => {
    const dot = el('i', { className: 'dot' });
    dot.style.background = view?.colorOf(i) ?? '#888';
    return el('span', { className: marbles[i].blank && m.bin?.label === '-' ? 'blank' : '' }, dot, `${marbles[i].title ? `${marbles[i].title}: ` : ''}${m.bin?.mark ?? 'stuck'}`);
  }))];
}

/** How the rods that say 1 add up. */
function sums(got) {
  const { diagram: { memory: how }, plans: [{ writers }], slots, slotOf } = machine;
  if (!how || got === null) return [];
  const parts = [...new Set(how.digits.map((d) => d.part))];
  return parts.map((part) => {
    const on = writers.map((w, i) => ({ w, on: memory[i] ^ w.inverse })).filter(({ w, on }) => on && how.digits[w.bit].part === part).map(({ w }) => w).sort((a, b) => how.digits[b.bit].bit - how.digits[a.bit].bit);
    const text = on.length > 20 ? `${on.length} rods say 1` : on.length ? on.map((w) => w.worth).join(' ').replace(/^\+/, '').replace(/ ([+-])/g, ' $1 ') : 'every rod says 0';
    return el('span', { className: 'how', textContent: `${parts.length > 1 ? `${slots[slotOf[part]].name}: ` : ''}${text}.` });
  });
}

function stopRun() { if (run) cancelAnimationFrame(run.frame); run = null; }

function drop() {
  // A chain starts at its first step.
  if (all.chain) { stopRun(); said = []; showStep(0); } else setBits(bits);
  release();
}

function release() {
  const runs = createRuns(machine, world, settings(), machine.marbles.map(() => ({ offset: (Math.random() - 0.5) * 1.2, memory })));
  if (!view) { for (const m of runs) while (!m.done) m.step(); finish(runs); return; }
  const current = run = { frame: 0 };
  view.showMarbles(runs);
  if ($('follow').checked) view.follow();
  let last = null, owed = 0;
  const tick = (now) => {
    if (run !== current) return;
    // Never catch up by more than a frame or two after a pause.
    owed += last === null ? 0 : (Math.min(now - last, 40) / 1000) * ($('slow').checked ? 0.25 : 1);
    last = now;
    const going = runs.filter((m) => !m.done);
    for (; owed > 0; owed -= 1 / 4000) for (const m of going) m.step();
    for (const m of going) if (m.done) land(m, runs.indexOf(m));
    if (runs.every((m) => m.done)) { finish(runs); return; }
    view.showMarbles(runs);
    current.frame = requestAnimationFrame(tick);
  };
  // Let the sliders finish moving first.
  current.frame = requestAnimationFrame(() => setTimeout(() => { if (run === current) current.frame = requestAnimationFrame(tick); }, 280));
}

/** Put a marble that has reached its bin to rest, and light the bin up. */
function land(m, i) {
  if (!m.bin) return;
  const { deck } = machine.marbles[i], plan = machine.plans[deck];
  m.x = m.bin.x; m.y = (m.bin.top ?? plan.binTop) + plan.dim.bin - m.radius;
  view?.highlight(deck, plan.bins.indexOf(m.bin));
}

function finish(runs) {
  run = null;
  runs.forEach((m, i) => land(m, i));
  view?.showMarbles(runs);
  if (machine.diagram.memory) memory = runs[0].written;
  const want = machine.answer(settings()), got = machine.read(runs.map((m) => m.bin), runs[0].written), ok = got === want, { marbles } = machine, many = marbles.length > 1;
  $('answer').replaceChildren(got === null && machine.diagram.memory && runs[0].bin ? 'A rod stopped halfway.' : got === null ? (many ? 'A marble got stuck.' : 'The marble got stuck.') : many ? `The marbles say ${got}. ` : machine.diagram.memory ? `The rods say ${got}. ` : `The marble landed on ${got}. `,
    ...(got === null ? [] : [el('span', { className: ok ? 'ok' : 'no', textContent: ok ? 'Correct' : `Expected ${want}` })]),
    ...marks(runs), ...sums(got), ...(got === null || machine.diagram.memory ? [] : explain(marbles, runs.map((m) => m.bin.label)).map((line) => el('span', { className: 'how', textContent: `${line[0].toUpperCase()}${line.slice(1)}.`.replace('..', '.') }))));
  if (!all.chain) return;
  if (got !== null) said[at] = got;
  drawSteps();
  if (!ok || at === all.chain.steps.length - 1) return;
  // Leave a moment to read it, then carry the answer to the next step.
  const pause = run = { frame: 0 };
  setTimeout(() => { if (run !== pause) return; run = null; const kept = said; showStep(at + 1); said = kept; release(); }, view ? 1400 : 0);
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
  const name = `${all.program.name}-marble-machine${all.chain ? 's' : ''}`, button = $('download'), label = button.textContent;
  button.disabled = true; button.textContent = 'Making the files…';
  hire({ ...built, print: true }, ({ files, error }) => {
    button.disabled = Boolean(worker); button.textContent = label;
    if (error) { showError(error); return; }
    const url = URL.createObjectURL(new Blob([toZip(files.map((f) => ({ ...f, name: `${name}/${f.name}` })))], { type: 'application/zip' }));
    el('a', { href: url, download: `${name}.zip` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
}

const OWN = {
  id: 'own', start: { left: 5, right: 2 }, source: `# Write your own program here.
machine scale
input left: 3
input right: 3

if left > right {
  output "LEFT"
}
if left < right {
  output "RIGHT"
}
output "SAME"
`,
};

// What people typed is kept in this browser, one draft per starting point, so
// looking at another example never loses work.
const KEY = 'marble-compiler';
let saved = { drafts: {}, last: 'adder' }, current = OWN;
try { const old = JSON.parse(localStorage.getItem(KEY)); if (old?.drafts) saved = old; } catch { /* storage is off or damaged: start fresh */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* the page works without it */ } };

const SHOWCASE = 'Showcase (very large)';

function open(id) {
  current = EXAMPLES.find((e) => e.id === id) ?? OWN;
  // The showcase takes long to build, so the page never starts with it.
  saved.last = current.group === SHOWCASE ? 'adder' : current.id;
  $('example').textContent = current.title ?? 'Your own program';
  for (const b of $('examples').querySelectorAll('button')) b.setAttribute('aria-current', b.value === current.id);
  save();
  $('source').value = saved.drafts[current.id] ?? current.source;
  $('source').setSelectionRange(0, 0);
  $('source').scrollTop = 0;
  showError(null);
  drawReset();
  clearTimeout(typing);
  build(current.start);
}

function drawReset() {
  $('own').hidden = current === OWN;
  $('reset').hidden = saved.drafts[current.id] === undefined;
  $('reset').textContent = current === OWN ? 'Start over' : 'Undo my changes';
}

function edited() {
  const { value } = $('source');
  if (value === current.source) delete saved.drafts[current.id]; else saved.drafts[current.id] = value;
  save(); drawReset(); drawLines();
  clearTimeout(typing); typing = setTimeout(() => build(), 350);
}

let helping = false; // the page itself is typing
/** Type for the user, in a way that Ctrl+Z can undo. */
function type(text) {
  const box = $('source');
  helping = true;
  if (!document.execCommand('insertText', false, text)) { box.setRangeText(text, box.selectionStart, box.selectionEnd, 'end'); edited(); }
  helping = false;
}

/** Keep the indentation tidy. Phones report text, not keys, so this listens to text. */
function indent(event) {
  const box = $('source'), { selectionStart: from, selectionEnd: to, value } = box;
  if (helping || event.isComposing) return;
  const line = value.slice(value.lastIndexOf('\n', from - 1) + 1, from), space = /^ */.exec(line)[0];
  if (event.inputType === 'insertLineBreak') {
    event.preventDefault();
    const opens = /\{\s*$/.test(line);
    type(`\n${space}${opens ? '  ' : ''}`);
    if (opens && value[to] === '}') { const at = box.selectionStart; type(`\n${space}`); box.setSelectionRange(at, at); }
  } else if (event.inputType === 'insertText' && event.data === '}' && from === to && line === space && space.length >= 2) {
    event.preventDefault();
    box.setSelectionRange(from - 2, from);
    type('}');
  }
}

for (const group of [SHOWCASE, 'Simple', 'Complex', 'Hard', 'Many answers', 'Several marbles', 'Lists, sets and text', 'Programs that use programs']) {
  const list = EXAMPLES.filter((e) => e.group === group).map((e) => el('button', { type: 'button', value: e.id, textContent: e.title }));
  $('examples').append(el('details', {}, el('summary', { textContent: group }), ...list));
}
/** Opens or closes the menu of examples. It opens at the example that is there now. */
function toggleMenu(show) {
  $('examples').hidden = !show;
  $('example').setAttribute('aria-expanded', show);
  if (!show) return;
  const now = $('examples').querySelector('[aria-current=true]');
  if (now) { now.parentElement.open = true; $('examples').scrollTop = now.offsetTop - 80; }
}
for (const e of EXAMPLES) $('use').append(el('option', { value: e.id, textContent: e.title }));
$('use').addEventListener('change', () => {
  const { id, source } = EXAMPLES.find((e) => e.id === $('use').value), box = $('source'), text = saved.drafts[id] ?? source;
  $('use').value = '';
  let added;
  try { added = parse(text); } catch { showError({ name: 'CompileError', message: 'that program has a mistake in it; open it and fix that first' }); return; }
  const names = [...box.value.matchAll(/^\s*machine\s+(\w+)/gm)].map((m) => m[1]), call = `${added.name}(${added.order.join(', ')})`;
  box.focus();
  if (!names.includes(added.name)) {
    box.setSelectionRange(0, 0);
    type(`${text.trimEnd()}\n\n# Use the program above as ${call}.\n${names.length ? '' : 'machine main\n'}`);
  }
  box.setSelectionRange(0, 0);
  box.scrollTop = 0;
});
$('build').addEventListener('change', () => build());
$('example').addEventListener('click', () => toggleMenu($('examples').hidden));
$('examples').addEventListener('click', ({ target }) => {
  if (target.tagName !== 'BUTTON') return;
  toggleMenu(false);
  $('example').focus();
  open(target.value);
});
document.addEventListener('pointerdown', ({ target }) => { if (!target.closest('.menu')) toggleMenu(false); });
document.querySelector('.menu').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') { toggleMenu(false); $('example').focus(); return; }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  toggleMenu(true);
  const items = [...$('examples').querySelectorAll('summary, details[open] button')], at = items.indexOf(document.activeElement);
  items[Math.max(0, Math.min(items.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))].focus();
});
$('source').addEventListener('input', edited);
$('source').addEventListener('beforeinput', indent);
$('source').addEventListener('scroll', () => { $('lines').scrollTop = $('source').scrollTop; });
$('own').addEventListener('click', () => { open(OWN.id); $('source').focus(); });
$('reset').addEventListener('click', () => {
  if (!confirm(current === OWN ? 'Delete your program and start over?' : 'Go back to the original example?')) return;
  delete saved.drafts[current.id];
  open(current.id); $('source').focus();
});
$('goto').addEventListener('click', () => {
  const box = $('source'), lines = box.value.split('\n'), at = lines.slice(0, wrongLine - 1).join('\n').length + (wrongLine > 1) + wrongCol - 1;
  box.focus(); box.setSelectionRange(at, at);
  box.scrollTop = (wrongLine - 4) * 21.7;
});
$('marble').addEventListener('change', () => build());
for (const id of ['cube', 'fast', 'memory', 'clear']) {
  $(id).checked = saved.options?.[id] ?? (id === 'clear' || id === 'memory');
  $(id).addEventListener('change', () => {
    // A machine is made for one of these two or for the other.
    if ($(id).checked && (id === 'cube' || id === 'fast')) $(id === 'cube' ? 'fast' : 'cube').checked = false;
    saved.options = { cube: $('cube').checked, fast: $('fast').checked, memory: $('memory').checked, clear: $('clear').checked };
    save();
    // The back does not need a new search.
    build(undefined, id === 'clear' && !worker && built?.source === $('source').value ? built.designs : undefined);
  });
}

// The left sidebar can be dragged wider. The style sheet keeps it from covering the machine.
const NARROWEST = 260;
function widen(width) {
  const { style } = document.documentElement, pane = document.querySelector('.code');
  if (width) style.setProperty('--left', `${Math.max(NARROWEST, Math.round(width))}px`); else style.removeProperty('--left');
  $('grip').setAttribute('aria-valuenow', Math.round(pane.offsetWidth));
  return width && pane.offsetWidth;
}
const keepWidth = (width) => { saved.left = widen(width); save(); };
widen(saved.left);
$('grip').addEventListener('pointerdown', (event) => { if (event.button) return; event.preventDefault(); $('grip').setPointerCapture(event.pointerId); $('grip').classList.add('held'); });
$('grip').addEventListener('pointermove', (event) => { if ($('grip').classList.contains('held')) widen(event.clientX); });
$('grip').addEventListener('lostpointercapture', () => { $('grip').classList.remove('held'); keepWidth(document.querySelector('.code').offsetWidth); });
$('grip').addEventListener('dblclick', () => keepWidth());
$('grip').addEventListener('keydown', ({ key }) => {
  const step = { ArrowLeft: -20, ArrowRight: 20 }[key];
  if (step) keepWidth(document.querySelector('.code').offsetWidth + step);
});
$('drop').addEventListener('click', drop);
$('stress').addEventListener('click', stress);
$('download').addEventListener('click', download);
$('apart').addEventListener('input', () => view?.pullApart(Number($('apart').value)));
$('fade').addEventListener('input', () => view?.fade(Number($('fade').value)));
$('bold').checked = saved.bold ?? false;
$('bold').addEventListener('change', () => { saved.bold = $('bold').checked; save(); view?.highlightMarbles(saved.bold); });
$('apart').addEventListener('change', () => { if (!run) view?.look(); });
for (const button of document.querySelectorAll('[data-look]')) button.addEventListener('click', () => view?.look(button.dataset.look));

try {
  view = createView($('board'), { onSlider: flip });
  view.highlightMarbles($('bold').checked);
} catch {
  $('board').replaceChildren(el('p', { textContent: 'There is no 3D view because WebGL is off in this browser. The rest of the page still works.' }));
}
open(saved.last);
