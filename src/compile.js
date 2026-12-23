import { parse, CompileError } from './lang.js';
import { analyze, answer, TooBig, TooLarge } from './symbolic.js';
import { single, splits, shares, partials, read, untag, mark } from './marbles.js';
import { plan as arrangeAll, guess, HUGE_LANES, maxAnswers } from './diagram.js';
import { withMemory, recall, bitName } from './memory.js';
import { dimensions, layout, depthOf, deckDepth, fallTime, leastTime } from './layout.js';
import { buildMachine } from './geometry.js';

// How far apart slider cells may be, from as close as possible to roomier.
// Closer cells make a narrower machine, but tracks then need more height.
const PITCHES = [0.6, 2.6, 4.6, 7];
/** The most decks in a machine. Eight are about 31 cm deep with 16 mm marbles. */
const MAX_DECKS = 8;
/** A program that fits in no other way gets this many. The result is far too big for most printers. */
const HUGE_DECKS = 40;
/**
 * One marble on one deck is easiest to build and to read, so anything else has
 * to earn its place. Its size is multiplied by this before comparing: least if
 * every marble has an output of its own, a little more if each has a decimal digit,
 * and most if there is something to work out. Whoever asks for a
 * cube asks for more decks, so there it takes less to get them.
 */
const HANDICAP = { space: { each: 1.1, share: 1.18, decimal: 1.2, sum: 1.33 }, cube: { each: 1.03, share: 1.06, decimal: 1.07, sum: 1.15 }, fast: { each: 1.02, share: 1.03, decimal: 1.03, sum: 1.06 } };

/** And every marble has to be worth it: it must make the machine this much smaller. */
const EACH_MARBLE = 0.015;

const checkMarble = (marble) => { if (!(marble >= 10 && marble <= 25)) throw new CompileError('the marble must be 10 to 25 mm across'); };

/**
 * What to make small: the space a machine takes up, or with `cube` mostly the
 * cube that has the same diagonal, which is least for a machine that is about
 * as wide as it is tall and deep. Space still counts for a quarter, or a machine
 * could get three times as big to become a little shorter. With `fast` it is the
 * time the slowest marble takes. Space hardly counts then: a machine twice as big
 * has to be 3.5% faster.
 */
const scoreOf = ({ cube, fast }) => (fast ? (w, h, d, space = w * h * d, time = leastTime(h)) => time * space ** 0.05 : cube ? (w, h, d, space = w * h * d) => (Math.hypot(w, h, d) / Math.sqrt(3)) ** 2.25 * space ** 0.25 : (w, h, d, space = w * h * d) => space);

/** Longer rods than this, in marbles, are too heavy for a glass marble to tip. */
const LONGEST_ROD = 20;
/**
 * Rods can be turned off. A flap that a hand has set stays put, but a rod has to be
 * tipped by the marble every time, so there is more that can go wrong.
 * Reading an answer off a row of rods takes some adding up, so memory has to make a machine this much better.
 * Rods make tall and thin machines, so for a cube shape they have to do more.
 */
const MEMORY = { space: 1.25, cube: 3, fast: 1.05 };
/** Rods for smaller marbles, in mm, bounce back too easily. */
const ROD_MARBLE = 16;

/** A fast machine is only used if it takes at most this much of the time of the smallest one. */
const WORTH_THE_SPACE = 0.9;

/** The best layout of a diagram, no bigger than `limit`. */
function smallest(diagram, { marble, cube, fast }, limit = Infinity, { pitches = PITCHES } = {}) {
  const dim = dimensions(marble, Boolean(diagram.memory) || diagram.stations.some((s) => s.rod)), score = scoreOf({ cube, fast }), decks = diagram.decks?.length ?? 1;
  const least = decks > 1 ? decks * deckDepth(dim) : depthOf(dim);
  let best = null;
  for (const extra of pitches) {
    const frame = layout(diagram, dim, dim.track + dim.wall + extra, { over: (w, h) => score(w, h, least) > (best?.size ?? limit) });
    const heavy = frame?.plans[0].writers.some((w) => frame.width - w.from > LONGEST_ROD * marble);
    const size = frame && !heavy ? score(frame.width, frame.height, frame.depth, frame.volume, fast ? fallTime(frame) : undefined) : Infinity;
    if (size < (best?.size ?? Infinity)) best = { frame, size };
  }
  return best;
}

const settings = ({ marble = 16, cube = false, fast = false, clear = true, memory = true } = {}) => { checkMarble(marble); return { memory: memory && marble >= ROD_MARBLE, marble, cube: cube && !fast, fast, clear }; };

/**
 * The slow part of compiling: search for the best arrangement. The result is
 * plain data, so this can run in a worker.
 */
export function design(source, options, analysis = analyze(typeof source === 'string' ? parse(source) : source)) {
  const set = settings(options), found = search(source, options, analysis);
  // With hundreds of columns every search takes long, and nobody will build it, so there one has to do.
  if (!set.fast || found.huge) return found;
  // A machine that is only faster on paper is not worth more space.
  const plain = search(source, { ...options, fast: false }, analysis), seconds = (diagram) => fallTime(smallest(diagram, set).frame);
  return seconds(found) < WORTH_THE_SPACE * seconds(plain) ? found : { ...plain, size: smallest(plain, set).size };
}

function search(source, options, analysis) {
  const set = settings(options), { huge = true } = options ?? {}, large = analysis.variables.length > 12;
  const find = (given, decks, ceiling) => bestSplit({ ...given, fast: set.fast }, set, (functions, how) => arrangeAll({ ...given, fast: set.fast, ...functions }, (d, limit) => smallest(d, set, limit, { pitches: large ? [PITCHES[0], PITCHES[2]] : PITCHES })?.size ?? Infinity, how), decks, ceiling);
  const worth = MEMORY[set.fast ? 'fast' : set.cube ? 'cube' : 'space'];
  // Quick to find, and if it is small, most of the other search can be skipped.
  const program = typeof source === 'string' ? parse(source) : source, memory = !set.memory ? null : withMemory(program, analysis, (d, limit) => smallest(d, set, limit, { pitches: large ? [PITCHES[0], PITCHES[2]] : PITCHES })?.size ?? Infinity);
  let diagram = find(analysis, MAX_DECKS, memory ? memory.size * worth : Infinity);
  if (memory && !(diagram?.value < memory.size * worth)) return memory;
  if (!diagram && huge) { diagram = find({ ...analysis, lanes: HUGE_LANES }, HUGE_DECKS); if (diagram) diagram.huge = true; }
  if (!diagram) {
    throw new TooLarge(`this machine would be more than ${HUGE_LANES} columns wide, even with several marbles, because the program has to remember too much at once. Try fewer input bits${set.memory ? '' : `, or use memory rods, with marbles of ${ROD_MARBLE} mm or more`}`);
  }
  return diagram;
}

/** How many marbles to use, what each of them does, and on which deck. */
function bestSplit(analysis, { cube, fast }, arrange, maxDecks = MAX_DECKS, ceiling = Infinity) {
  // Large programs take longer for every try, so they get fewer.
  const n = analysis.variables.length, huge = analysis.lanes > 0, patience = huge ? 0.01 : Math.min(1, (16 / n) ** 2), care = 0.25 * Math.min(1, 10 / n);
  const score = scoreOf({ cube, fast });
  // `ceiling` is what there is already. It counts as the best until something beats it.
  const start = ceiling < Infinity ? { value: ceiling } : null;
  let best = start;
  const alone = () => {
    const one = analysis.root !== null && analysis.dd.leaves(analysis.root) <= maxAnswers(analysis.lanes) ? arrange(single(analysis), { budget: patience, limit: ceiling }) : null;
    if (one && one.size < ceiling) best = { ...one, value: one.size };
  };
  if (!huge) alone();
  const attempt = (list) => {
    // Guess the size of every way to do it, try the most promising ones quickly,
    // and take care over the best of those.
    let drafts = [];
    for (const way of list) {
      try {
        const functions = way.build(), extra = HANDICAP[fast ? 'fast' : cube ? 'cube' : 'space'][way.kind] * (1 + (fast ? 0 : EACH_MARBLE) * way.marbles.length);
        for (const { size, split } of guess({ ...analysis, ...functions }, score, maxDecks)) drafts.push({ way, functions, extra, split, value: size * extra });
      } catch (error) { if (!(error instanceof TooBig)) throw error; }
    }
    const leaders = () => { drafts = drafts.filter((d) => d.value < Infinity).sort((a, b) => a.value - b.value); return drafts; };
    const attempt = ({ way, functions, split, extra }, budget, limit = Infinity) => {
      const found = arrange({ ...functions, split }, { budget, limit: limit / extra });
      return found ? { ...found, value: found.size * extra, split, marbles: way.marbles, kind: way.kind, key: way.key } : null;
    };
    // A guess can be off by half, but not by much more.
    drafts = leaders().filter((d) => d.value < 2 * (best?.value ?? Infinity)).slice(0, huge ? 3 : 8);
    for (const d of drafts) { d.tried = attempt(d, huge ? 0.005 : 0.04, best ? best.value * 1.3 : Infinity); d.value = d.tried?.value ?? Infinity; }
    if (huge) { best = leaders()[0]?.tried ?? best; return; }
    // The best two, and the best of another kind. A first draft may be a bit larger
    // than what is there, because it still gets better.
    const [first, second] = leaders(), finals = new Set([first, second, drafts.find((d) => d.way !== first.way)].filter(Boolean));
    for (const d of finals) for (const found of [d.tried, attempt(d, care, best ? best.value * 2 : Infinity)]) if (found?.value < (best?.value ?? Infinity)) best = found;
  };
  // One marble that needs hundreds of columns to say yes or no is far bigger than many that each look after a few of the inputs.
  if (huge) { attempt(shares(analysis, true)); if (best === start) alone(); }
  attempt([...splits(analysis), ...(huge ? [] : shares(analysis))]);
  if (huge && !best) attempt(shares(analysis));
  if (!best) attempt(shares(analysis, true));
  // Nothing fits? Then digits are worth it with fewer answers too.
  if (!best) attempt(splits(analysis, 3));
  if (!best) try { attempt(partials(analysis)); } catch (error) { if (!(error instanceof TooBig)) throw error; }
  return best === start ? null : best;
}

/** What to know before building a machine this big, or null. */
export function warning(machines) {
  const longest = Math.max(...machines.flatMap((m) => [m.width, m.height, m.depth])), marbles = Math.max(...machines.map((m) => m.marbles.length));
  if (longest < 2000 && marbles <= 26 && !machines.some((m) => m.diagram.huge)) return null;
  return `Very large: the longest side is ${(longest / 1000).toFixed(1)} m${marbles > 1 ? `, with ${marbles} marbles` : ''}. Fun to simulate, but not something to print.`;
}

/** Source code, or a parsed program, in. A machine out. `kernel` is an initialised manifold-3d module, which is not needed if the `parts` are there already. */
export function compile(kernel, source, { diagram, parts, ...options } = {}) {
  const set = settings(options), program = typeof source === 'string' ? parse(source) : source, analysis = analyze(program);
  diagram ??= design(source, set, analysis);
  const { frame } = smallest(diagram, set), { plans, width, height } = frame, depth = frame.depth + (set.clear ? plans[0].dim.floor : 0), split = diagram.split ?? [[0]];
  for (const w of plans[0].writers) Object.assign(w, bitName(diagram.memory.digits[w.bit], analysis));
  for (const plan of plans) for (const bin of plan.bins) {
    if (diagram.memory) { bin.label = bin.fn; bin.mark = JSON.parse(bin.fn).join(' ') || 'end'; continue; }
    const { marble, label } = diagram.marbles ? untag(bin.fn) : { label: bin.fn };
    bin.label = label;
    bin.mark = diagram.marbles ? mark(diagram.marbles[marble], label) : label;
  }
  const marbles = (diagram.marbles ?? [{ part: 0, slot: 0, title: null, whole: true }]).map((m, i) => { const deck = split.findIndex((own) => own.includes(i)); return { ...m, deck, start: split[deck].indexOf(i) }; });
  return {
    program, variables: analysis.variables, diagram, plans, plan: plans[0], marbles, width, height, depth, clear: set.clear,
    seconds: fallTime(frame),
    slots: analysis.slots, slotOf: analysis.slotOf,
    answer: (bits) => answer(analysis, bits),
    /** What it means when the marbles land in these bins. */
    read: (bins, written) => (bins.includes(null) ? null : diagram.memory ? recall(diagram.memory, diagram.memory.digits.map((_, i) => plans[0].writers.map((w, k) => (w.bit !== i || written[k] === null ? null : written[k] ^ w.inverse)).find((v) => v !== null) ?? null), bins[0].label, analysis) : read(marbles, bins.map((b) => b.label), analysis)),
    parts: parts ?? buildMachine(kernel, plans, analysis.variables, { clear: set.clear }),
  };
}
