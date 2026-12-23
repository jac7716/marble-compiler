// Decides what each marble works out.
//
// One marble can carry the whole answer to one of many bins. Or several marbles
// can each work out a part, all at once: one for every output, or, if there are
// many answers, one for every digit of a number in some base. Or each marble can look
// after a share of the answers, and lands in a blank bin if the answer is not one of its own.
//
// All marbles share the sliders, but each has its own tracks, so they never meet
// and the order in which they are dropped does not matter. That also means that
// they can be spread over several decks, one behind the other.

import { arithmetic, format } from './symbolic.js';
import { total } from './lang.js';

/** Several marbles that share bins would have to share tracks, so values carry their marble. */
const tag = (marble, label) => `${marble}|${Number.isInteger(label) && Math.abs(label) >= 1e21 ? BigInt(label) : label}`;
export const untag = (value) => { const at = value.indexOf('|'); return { marble: Number(value.slice(0, at)), label: value.slice(at + 1) }; };

/** Only what fits: every marble needs a column. */
export const MAX_MARBLES = 4096;
/** A marble that reads more bits of the numbers it multiplies needs too many bins. */
const MAX_PIECE = 8;
/** With fewer answers than this, one marble does well enough. */
const FEW = 12;
/** Digits are only for programs with at least this many different answers. */
export const MANY = 64;
/** The bin for "not one of mine". */
export const BLANK = '-';

/** Put together what the marbles say. `labels[i]` is the bin marble i landed in. */
export function read(marbles, labels, { slots, slotOf }) {
  if (marbles[0].blank) return labels.filter((l) => l !== BLANK).join('?') || '?';
  if (marbles[0].whole) return labels[0];
  const values = slotOf.map((_, part) => {
    const own = marbles.flatMap((m, i) => (m.part === part ? [i] : []));
    return own.length > 1 ? total(own.map((i) => labels[i]), own.map((i) => marbles[i].weight ?? 1)) : labels[own[0]];
  });
  return format(slots, slotOf, values);
}

/** The whole answer with one marble, or null if there are too many answers to even list. */
export const single = (analysis) => (analysis.root === null ? null : { ...analysis, roots: [analysis.root], marbles: null });

/** The lowest and highest value of an output, and how many values it has. Null if it is not a number. */
function range(dd, id) {
  const values = [...dd.nodes(id)].filter((x) => dd.isConstant(x)).map((x) => dd.value[x]);
  if (!values.every(Number.isInteger)) return null;
  return { low: values.reduce((a, b) => Math.min(a, b)), high: values.reduce((a, b) => Math.max(a, b)), count: values.length };
}

/**
 * How many digits an output needs in some base. The first digit takes the sign,
 * so -13 is -2 7 in base 10: two tens below zero, and seven up from there.
 */
function digitsNeeded({ low, high }, base) {
  let n = 1;
  while (base ** n <= high || Math.floor(high / base ** (n - 1)) - Math.floor(low / base ** (n - 1)) >= base) n++;
  return n;
}

/** Bases worth a try: all the small ones, and the smallest that need just two or three digits. */
function basesFor(ranges) {
  const bases = new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 16, 32, 64]);
  for (const r of ranges) for (const n of [2, 3]) {
    let base = 2;
    while (digitsNeeded(r, base) > n) base++;
    if (base <= 64) bases.add(base);
  }
  return [...bases].sort((a, b) => b - a);
}

/**
 * The ways to give each marble an output of its own, or one digit of an output.
 * With three places to land, a marble is a digit in base 3, with ten a decimal
 * digit, and so on. Only programs with at least `many` different answers use
 * digits, because one bin that has the whole answer is easier to read. `build`
 * makes the functions to arrange.
 */
export function splits(analysis, many = MANY) {
  const { dd, parts } = analysis, ranges = parts.map((p) => (p.digits ? null : range(dd, p))), seen = new Set(), found = [];
  const big = analysis.root === null || dd.leaves(analysis.root) >= many, long = ranges.map((r) => big && r !== null && r.count >= Math.min(many, FEW));
  for (const base of [Infinity, ...basesFor(ranges.filter((_, i) => long[i]))]) {
    const bits = Math.log2(base);
    // Numbers that are kept as binary digits can only be grouped into bases 2, 4, 8 and so on.
    if (parts.some((p) => p.digits) && !(bits <= 6 && Number.isInteger(bits))) continue;
    const marbles = parts.flatMap((p, part) => {
      if (p.digits) return groups(dd, p, bits).map((g) => ({ part, base, ...g }));
      const n = long[part] && base < Infinity ? digitsNeeded(ranges[part], base) : 1;
      if (n === 1) return [{ part, of: (v) => v }];
      // The largest digit first, as in a written number.
      return Array.from({ length: n }, (_, i) => {
        const weight = base ** (n - 1 - i);
        return { part, base, weight, of: i ? (v) => Math.floor(v / weight) - base * Math.floor(v / weight / base) : (v) => Math.floor(v / weight) };
      });
    });
    const key = marbles.some((m) => m.base) ? `base ${base}` : 'each';
    if (marbles.length < 2 || marbles.length > MAX_MARBLES || seen.has(key)) continue;
    seen.add(key);
    // Decimal digits can be read as they are, unless there may be a minus sign in front.
    const easy = base === 10 && ranges.every((r, i) => !long[i] || r.low >= 0);
    found.push({ kind: key === 'each' ? 'each' : easy ? 'decimal' : 'sum', key, marbles: describe(marbles, analysis), build: () => dd.copy(marbles.map((m) => m.make?.() ?? parts[m.part]), marbles.map((m, i) => (v) => tag(i, m.of?.(v) ?? v))) });
  }
  return found;
}

/** Binary digits taken `size` at a time, highest first. The last binary digit is the sign. */
function groups(dd, { digits }, size) {
  const signed = !(dd.isConstant(digits.at(-1)) && dd.value[digits.at(-1)] === 0), used = signed ? digits : digits.slice(0, -1);
  return Array.from({ length: Math.max(1, Math.ceil(used.length / size)) }, (_, i) => {
    const own = used.slice(i * size, (i + 1) * size), top = signed && (i + 1) * size >= used.length;
    return { weight: 2 ** (i * size), make: () => arithmetic(dd).plain({ digits: top ? own : [...own, dd.constant(0)] }) };
  }).reverse();
}

/**
 * The ways to share the answers out between marbles. Exactly one of them lands
 * in a bin with an answer. A share is either a run of neighbouring answers, or
 * everything that goes with one setting of one, two or three input bits. With `few`
 * it is for programs with few answers, such as yes and no, but far too much to work out:
 * each marble then only knows about the 256 or 512 inputs that start with its bits.
 */
export function shares(analysis, few = false) {
  const { dd, root, variables, order } = analysis, found = [];
  if (root === null) return found;
  const leaves = [...dd.nodes(root)].filter((x) => dd.isConstant(x)).map((x) => dd.value[x]);
  if (leaves.length < FEW !== few) return found;
  const sorted = leaves.every((v) => Number.isFinite(Number(v))) ? leaves.sort((a, b) => a - b) : leaves, place = new Map(sorted.map((v, i) => [v, i]));
  const add = (key, count, build) => found.push({ kind: 'share', key: `share ${key}`, marbles: Array.from({ length: count }, () => ({ part: 0, slot: 0, title: null, blank: true })), build });
  for (const count of few ? [] : [2, 3, 4, 6, 8, 12, 16]) {
    if (leaves.length < 3 * count) break;
    add(`answers ${count}`, count, () => dd.copy(Array(count).fill(root), Array.from({ length: count }, (_, i) => (v) => tag(i, Math.floor((place.get(v) * count) / leaves.length) === i ? v : BLANK))));
  }
  const top = [...variables.keys()].sort((a, b) => variables[b].bit - variables[a].bit || a - b);
  const lists = [['first', order], ['top', top], ['low', [...top].reverse()]];
  for (const [name, list] of few ? lists.slice(0, 1) : lists) for (const bits of few ? [variables.length - 9, variables.length - 8].filter((n) => n > 0) : [1, 2, 3]) {
    const chosen = list.slice(0, bits), count = 2 ** bits;
    if (chosen.length === bits && variables.length - bits >= 2) add(`${name} ${bits}`, count, () => {
      const blank = dd.constant(BLANK), roots = Array.from({ length: count }, (_, i) => chosen.reduce((f, v, k) => { const bit = dd.bit(order.indexOf(v)); return (i >> k) & 1 ? dd.choose(bit, f, blank) : dd.choose(bit, blank, f); }, root));
      return dd.copy(roots, roots.map((_, i) => (v) => tag(i, v)));
    });
  }
  return found;
}

/**
 * Long multiplication. If an input counts towards the answer bit by bit, as in
 * a * b, it can be cut into chunks. Each marble works out the answer for one
 * chunk with the others at zero, and the results only have to be added up.
 * This is for programs that fit in no other way.
 */
export function partials(analysis) {
  const { order, variables } = analysis, [part] = analysis.parts, found = [];
  if (analysis.parts.length > 1 || !(part.digits || range(analysis.dd, part))) return found;
  // Cutting makes many functions, so it gets a roomier set of its own.
  const { dd, roots } = analysis.dd.copy(part.digits ?? [part], undefined, 5_000_000), whole = part.digits ? { digits: roots } : roots[0];
  const long = arithmetic(dd), zeroOut = (id, v) => dd.restrict(id, order.indexOf(v), 0);
  // The same steps for plain values and for binary digits.
  const { sum, minus, set, same, finish } = part.digits ? {
    sum: (a, b) => long.LONG['+'](a, b), minus: (a, b) => long.minus(a, b), set: (f, v) => long.trim(f.digits.map((d) => zeroOut(d, v))), same: (a, b) => a.digits.join() === b.digits.join(), finish: long.plain,
  } : { sum: (a, b) => dd.combine('partial+', (x, y) => x + y, a, b), minus: (a, b) => dd.combine('partial-', (x, y) => x - y, a, b), set: zeroOut, same: (a, b) => a === b, finish: (f) => f };
  const without = (f, bits) => bits.reduce(set, f);
  /** The share of each chunk of an input; the first also gets what is there without it. */
  const cut = (id, chunks) => {
    const zero = without(id, chunks.flat());
    return chunks.map((c, i) => { const f = without(id, chunks.filter((o) => o !== c).flat()); return i ? minus(f, zero) : f; });
  };
  const inputs = [...new Set(variables.map((v) => v.input))].map((name) => variables.map((v, i) => i).filter((i) => variables[i].input === name).sort((a, b) => variables[a].bit - variables[b].bit));
  const chunked = (bits, size) => Array.from({ length: Math.ceil(bits.length / size) }, (_, i) => bits.slice(i * size, (i + 1) * size));
  const free = inputs.filter((bits) => bits.length > 1 && same(cut(whole, chunked(bits, 1)).reduce(sum), whole));
  if (!free.length) return found;
  const made = new Map([['', [whole]]]);
  const cutUp = (chosen) => {
    const key = chosen.join();
    if (!made.has(key)) made.set(key, cutUp(chosen.slice(0, -1)).flatMap((f) => cut(f, chunked(free[chosen.length - 1], chosen.at(-1)))));
    return made.get(key);
  };
  const choose = (i, chosen) => {
    if (i < free.length) { for (const size of new Set([free[i].length, 5, 4, 3, 2, 1].filter((s) => s <= free[i].length))) choose(i + 1, [...chosen, size]); return; }
    const count = chosen.reduce((n, size, k) => n * Math.ceil(free[k].length / size), 1);
    if (count < 2 || count > MAX_MARBLES || chosen.reduce((a, b) => a + b) > MAX_PIECE) return;
    found.push({
      kind: 'sum', key: `partial ${chosen}`, marbles: describe(Array.from({ length: count }, () => ({ part: 0 })), analysis),
      build: () => { const roots = cutUp(chosen).map(finish); return dd.copy(roots, roots.map((_, i) => (v) => tag(i, v)), 400_000); },
    });
  };
  choose(0, []);
  return found.sort((a, b) => a.marbles.length - b.marbles.length);
}

/** The outputs that take some putting together: which marbles they need, and how. */
function recipes(marbles) {
  return [...new Set(marbles.map((m) => m.slot))].map((slot) => {
    const own = marbles.flatMap((m, i) => (m.slot === slot ? [i] : [])), { base, title, text } = marbles[own[0]];
    return { own, title, text: text && own.length > 1, base: own.length > 1 ? base ?? null : null };
  });
}

/** A sum longer than this is not written out on the page. The assembly notes always have it. */
const MANY_TERMS = 20;

/**
 * How to get the answer from where the marbles landed, in words: one line for
 * every output that takes some working out. `labels` gives an example.
 */
export function explain(marbles, labels) {
  if (marbles.length < 2) return [];
  if (marbles[0].blank) return ['One marble has the answer. The others land in blank bins.'];
  return recipes(marbles).flatMap(({ own, title, text, base }) => {
    if (own.length < 2) return [];
    const start = title ? `${title}: ` : '';
    if (text) return [`${start}one character for each marble, in order`];
    const said = own.map((i) => Number(labels[i])), sum = total(own.map((i) => labels[i]), own.map((i) => marbles[i].weight ?? 1));
    if (own.length > MANY_TERMS) return [`${start}${base ? `digits in base ${base}` : `add up all ${own.length} bins`}, which gives ${sum}`];
    if (!base) return [`${start}add up the bins, ${said.join(' + ')} = ${sum}`];
    if (base === 10 && said[0] >= 0) return [`${start}one decimal digit each, ${said.join(' ')} is ${sum}`];
    return [`${start}digits in base ${base}, ${said.map((l, k) => { const { weight } = marbles[own[k]]; return weight > 1 ? `${l}×${weight}` : l; }).join(' + ')} = ${sum}`];
  });
}

/**
 * What to write on a bin. Marbles look the same, so if it matters which one
 * landed there, the bin also has the letter of its marble. In a text the bins
 * are letters already, so there the marbles have numbers.
 */
export const mark = ({ letter }, label) => { const said = label === ' ' ? '_' : label; return letter ? `${letter}${/^\d+$/.test(said) || /^\d+$/.test(letter) ? '' : ' '}${said}` : said; };

/** The same as a formula, such as 9 x A + 3 x B + C, for every output. */
export function formulas(marbles) {
  if (!marbles[0].letter) return [];
  return recipes(marbles).map(({ own, title, text, base }) => ({
    title: title ?? 'answer', base, text,
    sum: own.map((i) => marbles[i]).map((m) => (m.weight > 1 ? `${BigInt(m.weight)} x ${m.letter}` : m.letter)).join(text ? ' ' : ' + '),
  }));
}

/** A to Z, then AA, AB and so on, as in a spreadsheet. */
const letterOf = (i) => (i < 26 ? '' : letterOf(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

/** Which output each marble belongs to, what that is called, and the letter of the marble. */
function describe(marbles, { slots, slotOf }) {
  const lettered = slotOf.length > 1 || marbles.some((m) => m.base);
  return marbles.map(({ part, base, weight }, i) => {
    const slot = slotOf[part], { name, text } = slots[slot];
    return { part, slot, text, ...(base ? { base, weight } : {}), letter: !lettered ? null : text ? String(i + 1) : letterOf(i), title: slots.length > 1 ? name ?? `value ${slot + 1}` : null };
  });
}
