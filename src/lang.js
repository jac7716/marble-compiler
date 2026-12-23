// The Marble language: lexer and parser. symbolic.js runs the result.
//
//   machine div7
//   input n: 8                      # an 8-bit number
//   var r = 0
//   for i in 7 downto 0 {
//     r = (r * 2 + n[i]) % 7
//   }
//   output if r == 0 then "YES" else "NO"

export class CompileError extends Error {
  constructor(message, pos) {
    super(pos ? `line ${pos.line}, column ${pos.col}: ${message}` : message);
    this.name = 'CompileError';
    this.pos = pos ?? null;
  }
}

/**
 * Every bit is a slider with a row of its own, so the height of the machine grows
 * with them. This is far more than anyone would print; it only stops accidents.
 */
export const MAX_BITS = 1000;
/** The characters a text input can have. Each is five sliders; all of them at 0 is a blank. */
export const ALPHABET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ.,!?-';
const LETTER_BITS = 5;
const KEYWORDS = new Set(['machine', 'input', 'let', 'var', 'output', 'if', 'then', 'else', 'elif', 'while', 'and', 'or', 'not', 'for', 'in', 'to', 'downto', 'fn', 'return']);
const SYMBOLS = ['<<=', '>>=', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=', '+', '-', '*', '/', '%', '&', '|', '^', '!',
  '<', '>', '=', '(', ')', '[', ']', '{', '}', ':', ','];
// Habits from other languages, and what to write here instead.
const HINTS = {
  ...Object.fromEntries(['print', 'println', 'printf', 'console', 'echo'].map((w) => [w, 'use "output" to give the answer'])),
  ...Object.fromEntries(['const', 'int', 'bool', 'boolean', 'auto'].map((w) => [w, 'use "let" for a value that stays the same, or "var" for one that changes'])),
  ...Object.fromEntries(['def', 'function', 'func'].map((w) => [w, 'functions look like "fn double(x) = x * 2"'])),
  ...Object.fromEntries(['break', 'continue'].map((w) => [w, `there is no "${w}"; put the condition in a "while" or an "if"`])),
  append: 'lists have a fixed length; make one with "var a = [0] * 8" and fill it in', add: 'add to a set with "s |= {x}"',
  ord: 'use "code(c)", where "A" is 1', chr: 'use "char(n)", where 1 is "A"', length: 'use "len(x)"',
  range: 'count with "for i in 0 to 7 { … }"',
  input: 'inputs go outside any { }', fn: 'functions go outside any { }', machine: 'the name goes outside any { }',
  return: 'only a function can return; use "output" to give the answer',
};
const hint = (word) => (Object.hasOwn(HINTS, word) ? HINTS[word] : null);

export function lex(source) {
  const tokens = [];
  source.split(/\r?\n/).forEach((text, i) => {
    let c = 0;
    const line = i + 1;
    while (c < text.length) {
      const rest = text.slice(c), pos = { line, col: c + 1 };
      let m;
      if ((m = /^\s+/.exec(rest))) { c += m[0].length; continue; }
      if (rest[0] === '#') break;
      if (rest.startsWith('//')) throw new CompileError('comments start with "#", and "/" already rounds down', pos);
      if (rest.startsWith('**')) throw new CompileError('there is no "**"; multiply with "*"', pos);
      if (rest[0] === '.') throw new CompileError(hint(tokens.at(-1)?.value) ?? 'only whole numbers and plain names work here, so "." has no meaning', pos);
      if (rest[0] === ';') { tokens.push({ kind: 'newline', value: ';', pos }); c++; continue; }
      if ((m = /^(0b[01]+|0x[\da-fA-F]+|\d+)/.exec(rest))) {
        if (!Number.isSafeInteger(Number(m[0]))) throw new CompileError(`numbers in the program go up to ${Number.MAX_SAFE_INTEGER}`, pos);
        tokens.push({ kind: 'number', value: Number(m[0]), pos });
      } else if ((m = /^[A-Za-z_]\w*/.exec(rest))) tokens.push({ kind: KEYWORDS.has(m[0]) ? m[0] : 'name', value: m[0], pos });
      else if ((m = /^(?:"([^"]*)"|'([^']*)')/.exec(rest))) tokens.push({ kind: 'string', value: m[1] ?? m[2], pos });
      else if (/^["']/.test(rest)) throw new CompileError('this text is never closed with a matching quote', pos);
      else {
        const symbol = SYMBOLS.find((s) => rest.startsWith(s));
        if (!symbol) throw new CompileError(`unexpected character "${rest[0]}"`, pos);
        m = [symbol];
        tokens.push({ kind: symbol, value: symbol, pos });
      }
      c += m[0].length;
    }
    tokens.push({ kind: 'newline', value: 'end of line', pos: { line, col: text.length + 1 } });
  });
  tokens.push({ kind: 'eof', value: 'end of program', pos: tokens.at(-1)?.pos ?? { line: 1, col: 1 } });
  return tokens;
}

// Loosest-binding first. Bitwise operators bind tighter than comparisons,
// so `a & b == 1` means `(a & b) == 1`. The word `not` comes right before the
// comparisons, so `not a in b` means `not (a in b)`.
const LEVELS = [['or', '||'], ['and', '&&'], ['==', '!=', '<', '<=', '>', '>=', 'in'],
  ['|'], ['^'], ['&'], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
export const BUILTINS = { min: Math.min, max: Math.max, abs: Math.abs };
const ARITY = { min: [1, 2], max: [1, 2], abs: [1], len: [1], sum: [1], code: [1], char: [1] };
const COMPARISONS = LEVELS.findIndex((l) => l.includes('=='));

export function parse(source) {
  const tokens = lex(source);
  let at = 0;
  const peek = () => tokens[at];
  const accept = (...kinds) => (kinds.includes(peek().kind) ? tokens[at++] : null);
  const expect = (kind, what = `"${kind}"`) => {
    const t = accept(kind);
    if (!t) {
      const found = peek().kind;
      if (found === '=' && ['{', 'then', ')'].includes(kind)) throw new CompileError('use "==" to compare two values', peek().pos);
      if (found === ':' && kind === '{') throw new CompileError('put the block in { … } instead of using ":"', peek().pos);
      throw new CompileError(`expected ${what}, found "${peek().value}"`, peek().pos);
    }
    return t;
  };
  const skipLines = () => { while (accept('newline')); };

  // Names in scope, innermost last. A function starts a fresh frame but can
  // still read what was defined above it.
  let scopes = [new Map()], frame = 0;
  const lookup = (name) => { for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(name)) return { ...scopes[i].get(name), depth: i }; return null; };
  const declare = (t, kind, extra = {}) => {
    const old = lookup(t.value);
    if (old && old.depth >= frame) throw new CompileError(`"${t.value}" is already defined`, t.pos);
    scopes.at(-1).set(t.value, { kind, ...extra });
    return t.value;
  };
  const scoped = (body) => { scopes.push(new Map()); try { return body(); } finally { scopes.pop(); } };

  function expression() {
    skipLines();
    const start = accept('if');
    if (!start) return binary(0);
    const cond = expression(); skipLines(); expect('then');
    const yes = expression(); skipLines(); expect('else');
    return { type: 'if', cond, yes, no: expression(), pos: start.pos };
  }
  function binary(level) {
    if (level === LEVELS.length) return unary();
    const no = level === COMPARISONS ? accept('not') : null;
    if (no) return { type: 'unary', op: '!', arg: binary(level), pos: no.pos };
    let left = binary(level + 1);
    for (let op; (op = accept(...LEVELS[level]));) {
      skipLines();
      left = { type: 'binary', op: { and: '&&', or: '||' }[op.kind] ?? op.kind, left, right: binary(level + 1), pos: op.pos };
    }
    // `x not in s`
    if (level === COMPARISONS && peek().kind === 'not' && tokens[at + 1].kind === 'in') {
      const { pos } = accept('not');
      expect('in'); skipLines();
      return { type: 'unary', op: '!', arg: { type: 'binary', op: 'in', left, right: binary(level + 1), pos }, pos };
    }
    return left;
  }
  function unary() {
    const op = accept('!', 'not', '-');
    if (op) return { type: 'unary', op: op.kind === '-' ? '-' : '!', arg: unary(), pos: op.pos };
    let node = primary();
    for (let open; (open = accept('['));) {
      const index = expression(); skipLines(); expect(']');
      node = { type: 'index', arg: node, index, pos: open.pos };
    }
    return node;
  }
  const list = (close) => {
    const items = [];
    skipLines();
    if (accept(close)) return items;
    do { items.push(expression()); skipLines(); } while (accept(','));
    expect(close);
    return items;
  };
  function primary() {
    const t = accept('number', 'string', 'name', '(', '[', '{');
    if (!t) throw new CompileError(`expected a value, found "${peek().value}"`, peek().pos);
    if (t.kind === '(') { const e = expression(); skipLines(); expect(')'); return e; }
    if (t.kind === '[') return { type: 'array', items: list(']'), pos: t.pos };
    if (t.kind === '{') return { type: 'set', items: list('}'), pos: t.pos };
    if (t.kind !== 'name') return { type: 'literal', value: t.value, pos: t.pos };
    const known = lookup(t.value);
    if (accept('(')) {
      const args = list(')');
      if (known?.kind === 'machine') {
        const { inputs, groups, name } = known.program, want = [...inputs.filter((i) => !i.group), ...groups].length;
        if (args.length !== want) throw new CompileError(`"${name}" has ${want} input${want === 1 ? '' : 's'}, not ${args.length}`, t.pos);
        const counts = new Set(outputLists(known.program).map((o) => o.length));
        if (counts.size > 1) throw new CompileError(`"${name}" does not always give the same number of answers, so other machines cannot use it`, t.pos);
        return { type: 'machine', program: known.program, args, pos: t.pos };
      }
      const arity = known?.kind === 'fn' ? [known.arity] : !known && Object.hasOwn(ARITY, t.value) ? ARITY[t.value] : null;
      if (arity === null) throw new CompileError(hint(t.value) ?? `unknown function "${t.value}"`, t.pos);
      if (!arity.includes(args.length)) throw new CompileError(`"${t.value}" takes ${arity.join(' or ')} value${arity.at(-1) === 1 ? '' : 's'}, not ${args.length}`, t.pos);
      return { type: 'call', name: t.value, builtin: !known, args, pos: t.pos };
    }
    if (!known && /^(true|false)$/i.test(t.value)) return { type: 'literal', value: +(t.value.toLowerCase() === 'true'), pos: t.pos };
    if (!known) throw new CompileError(`"${t.value}" is not defined`, t.pos);
    if (known.kind === 'machine') throw new CompileError(`"${t.value}" is a machine; give it its inputs with (…)`, t.pos);
    if (known.kind === 'fn') throw new CompileError(`"${t.value}" is a function; call it with (…)`, t.pos);
    return { type: 'name', name: t.value, pos: t.pos };
  }

  const endLine = () => { if (!['eof', '}'].includes(peek().kind)) expect('newline', 'a new line or ";"'); };
  let answers = false, inFunction = false;
  // `output name = value` labels the value; `output value` does not.
  const outputs = () => {
    const list = [];
    while (accept('output')) {
      do {
        let name = null;
        if (peek().kind === 'name' && tokens[at + 1].kind === '=') { name = tokens[at].value; at += 2; }
        list.push({ name, value: expression() });
      } while (accept(','));
      endLine();
      const resume = at;
      skipLines();
      if (peek().kind !== 'output') at = resume;
    }
    answers = true;
    return list;
  };
  const block = () => scoped(() => {
    skipLines(); expect('{');
    const body = [];
    for (skipLines(); !accept('}'); skipLines()) {
      if (peek().kind === 'eof') throw new CompileError('this "{" block is never closed with "}"', peek().pos);
      body.push(statement());
    }
    return body;
  });

  function statement() {
    const start = peek(), { pos } = start;
    if (accept('let', 'var')) {
      const t = expect('name', 'a name'); expect('=');
      const value = expression();
      endLine();
      return { type: 'define', name: declare(t, start.kind), value, pos };
    }
    if (peek().kind === 'output') {
      if (inFunction) throw new CompileError('a function gives its value with "return", not "output"', pos);
      const list = outputs();
      skipLines();
      if (!['}', 'eof'].includes(peek().kind)) throw new CompileError('nothing after this output can run', peek().pos);
      return { type: 'output', outputs: list, pos };
    }
    if (accept('while')) return { type: 'while', cond: expression(), body: block(), pos };
    if (accept('for')) {
      if (peek().kind === '(') throw new CompileError('count with "for i in 0 to 7 { … }"', peek().pos);
      const t = expect('name', 'a name for the counter'); expect('in');
      if (peek().value === 'range') throw new CompileError(HINTS.range, peek().pos);
      const from = expression();
      if (peek().kind === '{') return scoped(() => ({ type: 'each', name: declare(t, 'counter'), list: from, body: block(), pos }));
      const way = accept('to', 'downto');
      if (!way) throw new CompileError(`expected "to" or "downto", found "${peek().value}"`, peek().pos);
      const to = expression();
      return scoped(() => ({ type: 'for', name: declare(t, 'counter'), from, to, step: way.kind === 'to' ? 1 : -1, body: block(), pos }));
    }
    if (accept('if', 'elif')) {
      const cond = expression(), yes = block();
      const resume = at;
      skipLines();
      let no = [];
      if (peek().kind === 'elif') no = [statement()];
      else if (accept('else')) no = peek().kind === 'if' ? [statement()] : block();
      else at = resume;
      return { type: 'when', cond, yes, no, pos };
    }
    if (accept('name')) {
      const known = lookup(start.value);
      if (!known) throw new CompileError(hint(start.value) ?? `"${start.value}" is not defined; start with "var ${start.value} = …"`, pos);
      if (known.kind !== 'var' && known.kind !== 'input') throw new CompileError(`"${start.value}" cannot be changed; only inputs and names made with "var" can`, pos);
      if (known.depth < frame) throw new CompileError(`a function cannot change "${start.value}", which is outside it`, pos);
      let index = null;
      if (accept('[')) { index = expression(); skipLines(); expect(']'); }
      const op = accept('=', '+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=', '<<=', '>>=', '+', '-');
      if (!op) throw new CompileError(`expected "=", found "${peek().value}"`, peek().pos);
      let value;
      // `x++` and `x--`
      if (op.kind === '+' || op.kind === '-') { expect(op.kind); value = { type: 'literal', value: 1, pos: op.pos }; }
      else value = expression();
      if (op.kind !== '=') {
        const self = { type: 'name', name: start.value, pos };
        value = { type: 'binary', op: op.kind.replace(/=$/, ''), left: index ? { type: 'index', arg: self, index, pos } : self, right: value, pos: op.pos };
      }
      endLine();
      return { type: 'assign', name: start.value, index, value, pos };
    }
    if (start.kind === 'elif' || start.kind === 'else') throw new CompileError(`this "${start.kind}" has no "if" before it`, pos);
    throw new CompileError(hint(start.value) ?? `expected a statement, found "${start.value}"`, pos);
  }

  const count = (close) => {
    const n = expect('number', 'how many there are');
    if (n.value < 1 || n.value > MAX_BITS) throw new CompileError(`there can be 1 to ${MAX_BITS} of these`, n.pos);
    expect(close);
    return n.value;
  };
  /** A list or a text comes in as one input for every item, such as cards[0]. */
  const group = (t, size, width, text) => {
    declare(t, 'input');
    program.order.push(t.value);
    const items = Array.from({ length: size }, (_, i) => ({ name: `${t.value}[${i}]`, label: `${t.value}${i}`, width, group: t.value, text, pos: t.pos }));
    program.inputs.push(...items);
    program.groups.push({ name: t.value, text, items: items.map((i) => i.name) });
  };
  const blank = () => ({ name: 'machine', order: [], groups: [], inputs: [], body: [], outputs: [] });
  let program = blank();
  // A file can have several machines. Each can use the ones above it, and the last
  // one is what gets built.
  const machines = [];
  const finish = (pos) => {
    const bits = program.inputs.reduce((n, i) => n + i.width, 0), which = machines.length || pos ? `the machine "${program.name}"` : 'the machine';
    if (!bits) throw new CompileError(`${which} needs at least one input, such as "input a: 2"`, pos);
    if (bits > MAX_BITS) throw new CompileError(`${which} has ${bits} input bits; the limit is ${MAX_BITS}`, pos);
    if (!answers) throw new CompileError(`${which} needs an output, such as "output a + 1"`, pos);
    program.end = tokens[Math.max(0, at - 1)].pos;
    return program;
  };
  for (skipLines(); !accept('eof'); skipLines()) {
    const { kind, pos } = peek();
    if (program.outputs.length && kind !== 'output' && kind !== 'machine') throw new CompileError('nothing after this output can run; put the output in an "if" to stop early, or move it to the end', pos);
    if (accept('machine')) {
      const t = expect('name', 'a machine name');
      if (program.inputs.length) {
        if (program.name === 'machine') throw new CompileError('the program above this line needs a name, such as "machine first" at its start', pos);
        machines.push(finish(pos));
        // The names inside a machine stay inside, and can be the same as a machine's.
        scopes = [new Map(machines.map((m) => [m.name, { kind: 'machine', program: m }])), new Map()]; frame = 1;
        program = blank(); answers = false;
      }
      if (machines.some((m) => m.name === t.value)) throw new CompileError(`there already is a machine "${t.value}"`, t.pos);
      program.name = t.value; endLine();
    }
    else if (accept('input')) {
      do {
        const t = expect('name', 'an input name'), size = accept('[') ? count(']') : null, colon = accept(':');
        if (colon && peek().kind === 'name' && peek().value === 'text') {
          at++;
          if (size !== null || !accept('[')) throw new CompileError('say how many characters there are, as in "input word: text[4]"', peek().pos);
          group(t, count(']'), LETTER_BITS, true);
          continue;
        }
        const width = colon ? expect('number', 'a number of bits') : null;
        if (width && (width.value < 1 || width.value > MAX_BITS)) throw new CompileError(`a number can be 1 to ${MAX_BITS} bits wide`, width.pos);
        if (size !== null) group(t, size, width?.value ?? 1, false);
        else { program.inputs.push({ name: declare(t, 'input'), width: width?.value ?? 1, pos: t.pos }); program.order.push(t.value); }
      } while (accept(','));
      if (peek().kind === '=') throw new CompileError('give the number of bits with ":", as in "input a: 4"', peek().pos);
      endLine();
    } else if (accept('fn')) {
      const t = expect('name', 'a function name'), params = [];
      expect('(');
      const outer = { scopes, frame };
      inFunction = true;
      scopes = [...scopes, new Map()]; frame = scopes.length - 1;
      if (!accept(')')) { do { params.push(declare(expect('name', 'a parameter name'), 'param')); } while (accept(',')); expect(')'); }
      const body = [];
      let value;
      if (accept('=')) { value = expression(); endLine(); }
      else {
        skipLines(); expect('{');
        for (skipLines(); !accept('return'); skipLines()) {
          if (['}', 'eof'].includes(peek().kind)) throw new CompileError('a function must end with "return"', peek().pos);
          body.push(statement());
        }
        value = expression(); skipLines(); expect('}', '"}" after return');
      }
      ({ scopes, frame } = outer); inFunction = false;
      // Declared last, so a function cannot call itself.
      program.body.push({ type: 'fn', name: declare(t, 'fn', { arity: params.length }), params, body, value, pos });
    } else if (kind === 'output') program.outputs = outputs();
    else program.body.push(statement());
  }
  finish();
  program.end = tokens.at(-1).pos;
  return Object.assign(program, { machines });
}

/** Every list of outputs in a program, wherever it is. */
export function outputLists({ body, outputs: last }) {
  const lists = last.length ? [last] : [];
  const visit = (statements) => { for (const s of statements) { if (s.type === 'output') lists.push(s.outputs); for (const inner of [s.body, s.yes, s.no]) if (Array.isArray(inner)) visit(inner); } };
  visit(body);
  return lists;
}

/** Bit `bit` of a number, which can be a BigInt if it is very long. */
export const bitOf = (value, bit) => (typeof value === 'bigint' ? Number((value >> BigInt(bit)) & 1n) : Math.floor(value / 2 ** bit) % 2);
/** The sum of values times whole weights, as a plain number if that is exact, or else a BigInt. */
export function total(values, weights) {
  const sum = values.reduce((s, v, i) => s + Number(v) * weights[i], 0);
  if (Number.isSafeInteger(sum) && weights.every((w) => Math.abs(w) <= Number.MAX_SAFE_INTEGER)) return sum;
  const exact = values.reduce((s, v, i) => s + BigInt(v) * BigInt(weights[i]), 0n);
  return Number.isSafeInteger(Number(exact)) ? Number(exact) : exact;
}

/** One entry per physical slider: which input, and which bit of it. */
export function bitVariables(program) {
  return program.inputs.flatMap(({ name, label = name, group, width }) => Array.from({ length: width }, (_, i) => {
    const bit = width - 1 - i;
    return { input: name, bit, weight: 2 ** bit, label: width === 1 ? label : group ? `${label}-${bit}` : `${label}${bit}` };
  }));
}
