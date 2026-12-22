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

export const MAX_BITS = 24;
const KEYWORDS = new Set(['machine', 'input', 'let', 'var', 'output', 'if', 'then', 'else', 'and', 'or', 'not', 'for', 'in', 'to', 'downto', 'fn', 'return']);
const SYMBOLS = ['<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '+', '-', '*', '/', '%', '&', '|', '^', '!',
  '<', '>', '=', '(', ')', '[', ']', '{', '}', ':', ','];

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
      if ((m = /^(0b[01]+|0x[\da-fA-F]+|\d+)/.exec(rest))) tokens.push({ kind: 'number', value: Number(m[0]), pos });
      else if ((m = /^[A-Za-z_]\w*/.exec(rest))) tokens.push({ kind: KEYWORDS.has(m[0]) ? m[0] : 'name', value: m[0], pos });
      else if ((m = /^"([^"]*)"/.exec(rest))) tokens.push({ kind: 'string', value: m[1], pos });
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
// so `a & b == 1` means `(a & b) == 1`.
const LEVELS = [['or', '||'], ['and', '&&'], ['==', '!=', '<', '<=', '>', '>='],
  ['|'], ['^'], ['&'], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
export const BUILTINS = { min: Math.min, max: Math.max, abs: Math.abs };
const ARITY = { min: 2, max: 2, abs: 1 };

export function parse(source) {
  const tokens = lex(source);
  let at = 0;
  const peek = () => tokens[at];
  const accept = (...kinds) => (kinds.includes(peek().kind) ? tokens[at++] : null);
  const expect = (kind, what = `"${kind}"`) => {
    const t = accept(kind);
    if (!t) throw new CompileError(`expected ${what}, found "${peek().value}"`, peek().pos);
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
    let left = binary(level + 1);
    for (let op; (op = accept(...LEVELS[level]));) {
      skipLines();
      left = { type: 'binary', op: { and: '&&', or: '||' }[op.kind] ?? op.kind, left, right: binary(level + 1), pos: op.pos };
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
    const t = accept('number', 'string', 'name', '(', '[');
    if (!t) throw new CompileError(`expected a value, found "${peek().value}"`, peek().pos);
    if (t.kind === '(') { const e = expression(); skipLines(); expect(')'); return e; }
    if (t.kind === '[') return { type: 'array', items: list(']'), pos: t.pos };
    if (t.kind !== 'name') return { type: 'literal', value: t.value, pos: t.pos };
    const known = lookup(t.value);
    if (accept('(')) {
      const args = list(')');
      const arity = known?.kind === 'fn' ? known.arity : !known && Object.hasOwn(ARITY, t.value) ? ARITY[t.value] : null;
      if (arity === null) throw new CompileError(`unknown function "${t.value}"`, t.pos);
      if (args.length !== arity) throw new CompileError(`"${t.value}" takes ${arity} value${arity === 1 ? '' : 's'}, not ${args.length}`, t.pos);
      return { type: 'call', name: t.value, builtin: !known, args, pos: t.pos };
    }
    if (!known) throw new CompileError(`"${t.value}" is not defined`, t.pos);
    if (known.kind === 'fn') throw new CompileError(`"${t.value}" is a function; call it with (…)`, t.pos);
    return { type: 'name', name: t.value, pos: t.pos };
  }

  const endLine = () => { if (!['eof', '}'].includes(peek().kind)) expect('newline', 'end of line'); };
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
    if (accept('for')) {
      const t = expect('name', 'a name for the counter'); expect('in');
      const from = expression(), way = accept('to', 'downto');
      if (!way) throw new CompileError(`expected "to" or "downto", found "${peek().value}"`, peek().pos);
      const to = expression();
      return scoped(() => ({ type: 'for', name: declare(t, 'counter'), from, to, step: way.kind === 'to' ? 1 : -1, body: block(), pos }));
    }
    if (accept('if')) {
      const cond = expression(), yes = block();
      const resume = at;
      skipLines();
      let no = [];
      if (accept('else')) no = peek().kind === 'if' ? [statement()] : block();
      else at = resume;
      return { type: 'when', cond, yes, no, pos };
    }
    if (accept('name')) {
      const known = lookup(start.value);
      if (!known) throw new CompileError(`"${start.value}" is not defined; start with "var ${start.value} = …"`, pos);
      if (known.kind !== 'var') throw new CompileError(`"${start.value}" cannot be changed; only names made with "var" can`, pos);
      if (known.depth < frame) throw new CompileError(`a function cannot change "${start.value}", which is outside it`, pos);
      let index = null;
      if (accept('[')) { index = expression(); skipLines(); expect(']'); }
      const op = accept('=', '+=', '-=');
      if (!op) throw new CompileError(`expected "=", found "${peek().value}"`, peek().pos);
      let value = expression();
      if (op.kind !== '=') {
        const self = { type: 'name', name: start.value, pos };
        value = { type: 'binary', op: op.kind[0], left: index ? { type: 'index', arg: self, index, pos } : self, right: value, pos: op.pos };
      }
      endLine();
      return { type: 'assign', name: start.value, index, value, pos };
    }
    throw new CompileError(`expected a statement, found "${start.value}"`, pos);
  }

  const program = { name: 'machine', inputs: [], body: [], outputs: [] };
  for (skipLines(); !accept('eof'); skipLines()) {
    const { kind, pos } = peek();
    if (program.outputs.length && kind !== 'output') throw new CompileError('output must come last', pos);
    if (accept('machine')) { program.name = expect('name', 'a machine name').value; endLine(); }
    else if (accept('input')) {
      do {
        const t = expect('name', 'an input name');
        const width = accept(':') ? expect('number', 'a number of bits') : null;
        if (width && (width.value < 1 || width.value > MAX_BITS)) throw new CompileError(`inputs can be 1 to ${MAX_BITS} bits wide`, width.pos);
        program.inputs.push({ name: declare(t, 'input'), width: width?.value ?? 1, pos: t.pos });
      } while (accept(','));
      endLine();
    } else if (accept('fn')) {
      const t = expect('name', 'a function name'), params = [];
      expect('(');
      const outer = { scopes, frame };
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
      ({ scopes, frame } = outer);
      // Declared last, so a function cannot call itself.
      program.body.push({ type: 'fn', name: declare(t, 'fn', { arity: params.length }), params, body, value, pos });
    } else if (accept('output')) {
      do {
        // `output name = expr` labels the value; `output expr` does not.
        let name = null;
        if (peek().kind === 'name' && tokens[at + 1].kind === '=') { name = tokens[at].value; at += 2; }
        program.outputs.push({ name, value: expression() });
      } while (accept(','));
      endLine();
    } else program.body.push(statement());
  }
  const bits = program.inputs.reduce((n, i) => n + i.width, 0);
  if (!bits) throw new CompileError('the machine needs at least one input');
  if (bits > MAX_BITS) throw new CompileError(`the machine has ${bits} input bits; the limit is ${MAX_BITS}`);
  if (!program.outputs.length) throw new CompileError('the machine needs an output');
  return program;
}

/** One entry per physical slider: which input, and which bit of it. */
export function bitVariables(program) {
  return program.inputs.flatMap(({ name, width }) => Array.from({ length: width }, (_, i) => {
    const bit = width - 1 - i;
    return { input: name, bit, weight: 2 ** bit, label: width === 1 ? name : `${name}${bit}` };
  }));
}
