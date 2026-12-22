// The Marble language: lexer, parser, checker and evaluator.
//
//   machine adder          # optional name
//   input a: 2             # a two-bit number, 0..3
//   input b: 2
//   let total = a + b
//   output total           # the bin the marble should land in
//
// Values are integers, or strings when you want bins with words on them.

export class CompileError extends Error {
  constructor(message, pos) {
    super(pos ? `line ${pos.line}, column ${pos.col}: ${message}` : message);
    this.name = 'CompileError';
    this.pos = pos ?? null;
  }
}

export const MAX_BITS = 10;
const KEYWORDS = new Set(['machine', 'input', 'let', 'output', 'if', 'then', 'else', 'and', 'or', 'not']);
const SYMBOLS = ['<<', '>>', '<=', '>=', '==', '!=', '&&', '||',
  '+', '-', '*', '/', '%', '&', '|', '^', '!', '<', '>', '=', '(', ')', '[', ']', ':', ','];

export function lex(source) {
  const tokens = [];
  source.split(/\r?\n/).forEach((text, i) => {
    let c = 0;
    const line = i + 1;
    while (c < text.length) {
      const rest = text.slice(c);
      const pos = { line, col: c + 1 };
      let m;
      if ((m = /^\s+/.exec(rest))) { c += m[0].length; continue; }
      if (rest[0] === '#') break;
      if ((m = /^(0b[01]+|\d+)/.exec(rest))) tokens.push({ kind: 'number', value: Number(m[0]), pos });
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
const FUNCTIONS = { min: Math.min, max: Math.max, abs: Math.abs };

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
      const index = expression(); expect(']');
      node = { type: 'bit', arg: node, index, pos: open.pos };
    }
    return node;
  }
  function primary() {
    const t = accept('number', 'string', 'name', '(');
    if (!t) throw new CompileError(`expected a value, found "${peek().value}"`, peek().pos);
    if (t.kind === '(') { const e = expression(); skipLines(); expect(')'); return e; }
    if (t.kind !== 'name') return { type: 'literal', value: t.value, pos: t.pos };
    if (!accept('(')) return { type: 'name', name: t.value, pos: t.pos };
    if (!Object.hasOwn(FUNCTIONS, t.value)) throw new CompileError(`unknown function "${t.value}" (try min, max or abs)`, t.pos);
    const args = [expression()];
    while (accept(',')) args.push(expression());
    expect(')');
    return { type: 'call', name: t.value, args, pos: t.pos };
  }

  const program = { name: 'machine', inputs: [], lets: [], outputs: [] };
  const known = new Set();
  const declare = (t) => {
    if (known.has(t.value)) throw new CompileError(`"${t.value}" is already defined`, t.pos);
    known.add(t.value);
    return t.value;
  };
  for (skipLines(); !accept('eof'); skipLines()) {
    if (accept('machine')) program.name = expect('name', 'a machine name').value;
    else if (accept('input')) {
      do {
        const t = expect('name', 'an input name');
        const width = accept(':') ? expect('number', 'a number of bits') : null;
        if (width && (width.value < 1 || width.value > MAX_BITS)) throw new CompileError(`inputs can be 1 to ${MAX_BITS} bits wide`, width.pos);
        program.inputs.push({ name: declare(t), width: width?.value ?? 1, pos: t.pos });
      } while (accept(','));
    } else if (accept('let')) {
      const t = expect('name', 'a name'); expect('=');
      const value = expression();
      checkNames(value, known);
      program.lets.push({ name: declare(t), value });
    } else if (accept('output')) {
      do {
        // `output name = expr` labels the value; `output expr` does not.
        let name = null;
        if (peek().kind === 'name' && tokens[at + 1].kind === '=') { name = tokens[at].value; at += 2; }
        const value = expression();
        checkNames(value, known);
        program.outputs.push({ name, value });
      } while (accept(','));
    } else throw new CompileError(`expected input, let or output, found "${peek().value}"`, peek().pos);
    if (peek().kind !== 'eof') expect('newline', 'end of line');
  }
  const bits = program.inputs.reduce((n, i) => n + i.width, 0);
  if (!bits) throw new CompileError('the machine needs at least one input');
  if (bits > MAX_BITS) throw new CompileError(`the machine has ${bits} input bits; the limit is ${MAX_BITS}`);
  if (!program.outputs.length) throw new CompileError('the machine needs an output');
  return program;
}

function checkNames(node, known) {
  if (node.type === 'name' && !known.has(node.name)) throw new CompileError(`"${node.name}" is not defined`, node.pos);
  for (const child of [node.cond, node.yes, node.no, node.left, node.right, node.arg, node.index, ...(node.args ?? [])]) {
    if (child) checkNames(child, known);
  }
}

const BINARY = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b,
  '/': (a, b) => Math.floor(a / b), '%': (a, b) => ((a % b) + b) % b,
  '&': (a, b) => a & b, '|': (a, b) => a | b, '^': (a, b) => a ^ b,
  '<<': (a, b) => a << b, '>>': (a, b) => a >> b,
  '<': (a, b) => +(a < b), '<=': (a, b) => +(a <= b), '>': (a, b) => +(a > b), '>=': (a, b) => +(a >= b),
};

export function evaluate(node, env) {
  const number = (n) => {
    const v = evaluate(n, env);
    if (typeof v !== 'number') throw new CompileError(`expected a number, found "${v}"`, n.pos);
    return v;
  };
  switch (node.type) {
    case 'literal': return node.value;
    case 'name': return env[node.name];
    case 'if': return evaluate(number(node.cond) ? node.yes : node.no, env);
    case 'unary': return node.op === '-' ? -number(node.arg) : +!number(node.arg);
    case 'bit': return (number(node.arg) >> number(node.index)) & 1;
    case 'call': return FUNCTIONS[node.name](...node.args.map(number));
    case 'binary': {
      if (node.op === '&&') return number(node.left) ? +!!number(node.right) : 0;
      if (node.op === '||') return number(node.left) ? 1 : +!!number(node.right);
      if (node.op === '==') return +(evaluate(node.left, env) === evaluate(node.right, env));
      if (node.op === '!=') return +(evaluate(node.left, env) !== evaluate(node.right, env));
      const a = number(node.left), b = number(node.right);
      if ((node.op === '/' || node.op === '%') && b === 0) {
        const values = Object.entries(env).map(([k, v]) => `${k}=${v}`).join(', ');
        throw new CompileError(`division by zero when ${values}`, node.pos);
      }
      return BINARY[node.op](a, b);
    }
  }
}

/** One entry per physical slider: which input, and which bit of it. */
export function bitVariables(program) {
  return program.inputs.flatMap(({ name, width }) => Array.from({ length: width }, (_, i) => {
    const bit = width - 1 - i;
    return { input: name, bit, weight: 2 ** bit, label: width === 1 ? name : `${name}${bit}` };
  }));
}

/** Evaluate the program for every input. Bit v of a row's index is variable v. */
export function truthTable(program) {
  const variables = bitVariables(program);
  const labels = [], ids = new Map();
  const table = Array.from({ length: 2 ** variables.length }, (_, row) => {
    const env = Object.fromEntries(program.inputs.map((i) => [i.name, 0]));
    variables.forEach((v, i) => { if ((row >> i) & 1) env[v.input] += v.weight; });
    for (const { name, value } of program.lets) env[name] = evaluate(value, env);
    const values = program.outputs.map(({ name, value }) => {
      const v = evaluate(value, env);
      return name && program.outputs.length > 1 ? `${name}=${v}` : String(v);
    });
    const label = values.join(' ');
    if (!ids.has(label)) { ids.set(label, labels.length); labels.push(label); }
    return ids.get(label);
  });
  return { variables, table, labels };
}
