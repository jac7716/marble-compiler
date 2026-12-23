import { parse, CompileError } from './lang.js';
import { analyze, answer, TooBig, TooLarge } from './symbolic.js';
import { single, splits, shares, partials, read, untag, mark } from './marbles.js';
import { plan as arrangeAll, guess, HUGE_LANES, maxAnswers } from './diagram.js';
import { dimensions, layout, depthOf, deckDepth } from './layout.js';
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
const HANDICAP = { space: { each: 1.1, share: 1.18, decimal: 1.2, sum: 1.33 }, cube: { each: 1.03, share: 1.06, decimal: 1.07, sum: 1.15 } };

/** And every marble has to be worth it: it must make the machine this much smaller. */
const EACH_MARBLE = 0.015;

const checkMarble = (marble) => { if (!(marble >= 10 && marble <= 25)) throw new CompileError('the marble must be 10 to 25 mm across'); };

/**
 * What to make small: the space a machine takes up, or with `cube` mostly the
 * cube that has the same diagonal, which is least for a machine that is about
 * as wide as it is tall and deep. Space still counts for a quarter, or a machine
 * could get three times as big to become a little shorter.
 */
const scoreOf = (cube) => (cube ? (w, h, d, space = w * h * d) => (Math.hypot(w, h, d) / Math.sqrt(3)) ** 2.25 * space ** 0.25 : (w, h, d, space = w * h * d) => space);

/** The best layout of a diagram, no bigger than `limit`. */
function smallest(diagram, { marble, cube, wheels }, limit = Infinity, { pitches = PITCHES, spare = false } = {}) {
  const dim = dimensions(marble, diagram.stations.some((s) => s.rod)), score = scoreOf(cube), decks = diagram.decks?.length ?? 1;
  const least = decks > 1 ? decks * deckDepth(dim) : depthOf(dim);
  let best = null;
  for (const extra of pitches) {
    const frame = layout(diagram, dim, dim.track + dim.wall + extra, { wheels, spare, over: (w, h) => score(w, h, least) > (best?.size ?? limit) });
    const size = frame ? score(frame.width, frame.height, frame.depth, frame.volume) : Infinity;
    if (size < (best?.size ?? Infinity)) best = { frame, size };
  }
  return best;
}

const settings = ({ marble = 16, cube = false, wheels = false, clear = true } = {}) => { checkMarble(marble); return { marble, cube, wheels, clear }; };

/**
 * The slow part of compiling: search for the best arrangement. The result is
 * plain data, so this can run in a worker.
 */
export function design(source, options, analysis = analyze(typeof source === 'string' ? parse(source) : source)) {
  const set = settings(options), { huge = true } = options ?? {}, large = analysis.variables.length > 12;
  const search = (given, decks) => bestSplit(given, set.cube, (functions, how) => arrangeAll({ ...given, ...functions }, (d, limit) => smallest(d, set, limit, { pitches: large ? [PITCHES[0], PITCHES[2]] : PITCHES })?.size ?? Infinity, how), decks);
  let diagram = search(analysis, MAX_DECKS);
  if (!diagram && huge) { diagram = search({ ...analysis, lanes: HUGE_LANES }, HUGE_DECKS); if (diagram) diagram.huge = true; }
  if (!diagram) {
    throw new TooLarge(`this machine would be more than ${HUGE_LANES} columns wide, even with several marbles, because the program has to remember too much at once. Try fewer input bits`);
  }
  return diagram;
}

/** How many marbles to use, what each of them does, and on which deck. */
function bestSplit(analysis, cube, arrange, maxDecks = MAX_DECKS) {
  // Large programs take longer for every try, so they get fewer.
  const n = analysis.variables.length, huge = analysis.lanes > 0, patience = huge ? 0.01 : Math.min(1, (16 / n) ** 2), care = 0.25 * Math.min(1, 10 / n);
  const score = scoreOf(cube), one = analysis.root !== null && analysis.dd.leaves(analysis.root) <= maxAnswers(analysis.lanes) ? arrange(single(analysis), { budget: patience }) : null;
  let best = one && { ...one, value: one.size };
  const attempt = (list) => {
    // Guess the size of every way to do it, try the most promising ones quickly,
    // and take care over the best of those.
    let drafts = [];
    for (const way of list) {
      try {
        const functions = way.build(), extra = HANDICAP[cube ? 'cube' : 'space'][way.kind] * (1 + EACH_MARBLE * way.marbles.length);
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
  attempt([...splits(analysis), ...(huge ? [] : shares(analysis))]);
  if (huge && !best) attempt(shares(analysis));
  // Nothing fits? Then digits are worth it with fewer answers too.
  if (!best) attempt(splits(analysis, 3));
  if (!best) try { attempt(partials(analysis)); } catch (error) { if (!(error instanceof TooBig)) throw error; }
  return best;
}

/** What to know before building a machine this big, or null. */
export function warning(machines) {
  const longest = Math.max(...machines.flatMap((m) => [m.width, m.height, m.depth])), marbles = Math.max(...machines.map((m) => m.marbles.length));
  if (longest < 2000 && marbles <= 26 && !machines.some((m) => m.diagram.huge)) return null;
  return `This is a very large machine: its longest side is ${(longest / 1000).toFixed(1)} m${marbles > 1 ? `, and it needs ${marbles} marbles` : ''}. It is meant for the simulation. Printing it would take a huge amount of plastic and time, and it may not work in real life.`;
}

/** Source code, or a parsed program, in. A machine out. `kernel` is an initialised manifold-3d module. */
export function compile(kernel, source, { diagram, ...options } = {}) {
  const set = settings(options), program = typeof source === 'string' ? parse(source) : source, analysis = analyze(program);
  diagram ??= design(source, set, analysis);
  const { frame } = smallest(diagram, set, Infinity, { spare: true }), { plans, width, height } = frame, depth = frame.depth + (set.clear ? plans[0].dim.floor : 0), split = diagram.split ?? [[0]];
  for (const plan of plans) for (const bin of plan.bins) {
    const { marble, label } = diagram.marbles ? untag(bin.fn) : { label: bin.fn };
    bin.label = label;
    bin.mark = diagram.marbles ? mark(diagram.marbles[marble], label) : label;
  }
  const marbles = (diagram.marbles ?? [{ part: 0, slot: 0, title: null, whole: true }]).map((m, i) => { const deck = split.findIndex((own) => own.includes(i)); return { ...m, deck, start: split[deck].indexOf(i) }; });
  return {
    program, variables: analysis.variables, diagram, plans, plan: plans[0], marbles, width, height, depth, clear: set.clear,
    answer: (bits) => answer(analysis, bits),
    /** What it means when the marbles land in these bins. */
    read: (bins) => (bins.includes(null) ? null : read(marbles, bins.map((b) => b.label), analysis)),
    parts: buildMachine(kernel, plans, analysis.variables, { clear: set.clear }),
  };
}
