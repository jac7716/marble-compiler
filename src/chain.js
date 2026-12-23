// Programs that use other machines. They can become one machine, or a chain: every
// machine is built separately, and its answer is set by hand on the sliders of
// the next one. A machine that is used three times is printed once.
import { parse, outputLists, bitOf, CompileError } from './lang.js';
import { analyze, answer, inputValue, NoChain, NextStep } from './symbolic.js';
import { design, compile, warning } from './compile.js';

/** Setting sliders by hand is work, so a chain has to be this much smaller than one machine. */
const WORTH_IT = 0.5;
/** Input bits while looking for steps. Every step adds its answer. */
const MAX_LEVELS = 4000;

const width = (inputs) => inputs.reduce((n, i) => n + i.width, 0);

/** How many bits each answer of a machine needs on a slider. */
function answerWidths(program, { dd, parts, slots }) {
  const count = outputLists(program)[0].length;
  if (parts.length !== count || slots.some((s) => s.text)) throw new NoChain(`the answer of "${program.name}" is not a number`);
  return parts.map((part) => {
    const sign = part.digits?.at(-1), signed = part.digits && !(dd.isConstant(sign) && dd.value[sign] === 0);
    if (part.digits && !signed) return part.digits.length - 1;
    const values = part.digits ? [-1] : [...dd.nodes(part)].filter((id) => dd.isConstant(id)).map((id) => dd.value[id]);
    if (!values.every((v) => Number.isInteger(v))) throw new NoChain(`the answer of "${program.name}" is not always a number`);
    if (values.some((v) => v < 0)) throw new NoChain(`the answer of "${program.name}" can be below zero, and sliders cannot show that`);
    return Math.max(1, Math.max(...values).toString(2).length);
  });
}

/**
 * The machines of a chain, and the steps to take with them. With `trusted`, the
 * program is known to run without mistakes, so every number fits where it goes.
 * Throws NoChain if the program cannot be split.
 */
export function chainOf(program, { trusted = false } = {}) {
  const found = new Map(), extra = [], sizes = new Map(), used = new Map(), chain = { steps: found, unused: [], groups: program.groups, trusted };
  const taken = new Set([...program.inputs.map((i) => i.name), ...program.groups.map((g) => g.name)]);
  const add = ({ key, program: other, from }) => {
    if (!sizes.has(other)) sizes.set(other, answerWidths(other, analyze(other)));
    let name;
    do { used.set(other, (used.get(other) ?? 0) + 1); name = `${other.name}${used.get(other)}`; } while (taken.has(name));
    const labels = outputLists(other)[0].map((o) => o.name), outputs = labels.map((label, i) => (labels.length > 1 ? `${name}_${label ?? i + 1}` : name));
    outputs.forEach((o, i) => { taken.add(o); extra.push({ name: o, label: sizes.get(other)[i] > 1 ? `${o}-` : o, width: sizes.get(other)[i], pos: program.end }); });
    found.set(key, { name, program: other, from, outputs });
  };
  // Run the program, and every time it needs an answer that is not there yet, add
  // the step that gives it.
  let analysis;
  for (;;) {
    const inputs = [...program.inputs, ...extra];
    if (width(inputs) > MAX_LEVELS) throw new NoChain('it needs too many steps');
    try { analysis = analyze({ ...program, inputs, chain }); break; } catch (error) {
      if (error instanceof NextStep) add(error.step);
      else if (error instanceof CompileError) throw new NoChain(`without the other machines, ${error.message}`);
      else throw error;
    }
  }
  const { dd, root, parts, order, variables } = analysis, needs = new Set();
  for (const id of root === null ? parts.flatMap((p) => p.digits ?? p) : [root]) for (const n of dd.nodes(id)) if (!dd.isConstant(n)) needs.add(variables[order[dd.level[n]]].input);
  let steps = [...found.values()];
  // Often the last machine only passes on what the one before it says.
  const names = outputLists(program)[0].map((o) => o.name), last = chain.last?.join(), end = steps.find((s) => s.outputs.join() === last);
  const same = end && (names.length === 1 || names.join() === outputLists(end.program)[0].map((o) => o.name).join());
  // Leave out steps whose answer is never used.
  const wanted = new Set(same ? end.outputs : needs);
  for (const s of [...steps].reverse()) if (s.outputs.some((o) => wanted.has(o))) for (const f of s.from) if (f.input) wanted.add(f.input);
  steps = steps.filter((s) => s.outputs.some((o) => wanted.has(o))).map((s) => ({ ...s, inputs: s.program.order.flatMap((n) => s.program.groups.find((g) => g.name === n)?.items ?? [n]) }));
  if (same) steps.push(...steps.splice(steps.findIndex((s) => s.name === end.name), 1));
  else if (needs.size) {
    const all = [...program.inputs, ...extra], groups = program.groups.filter((g) => g.items.every((i) => needs.has(i)));
    const inputs = all.filter((i) => needs.has(i.name)).map((i) => (!i.group || groups.some((g) => g.name === i.group) ? i : { ...i, group: undefined }));
    const rest = { ...program, inputs, groups, chain: { ...chain, unused: all.filter((i) => !needs.has(i.name)).map((i) => i.name) } };
    steps.push({ name: program.name, program: rest, inputs: inputs.map((i) => i.name), from: inputs.map((i) => ({ input: i.name })), outputs: [] });
  }
  if (steps.length < 2) throw new NoChain('it does not use other machines');
  const programs = [...new Set(steps.map((s) => s.program))];
  return { programs, steps: steps.map((s) => ({ ...s, machine: programs.indexOf(s.program), call: `${s.program.name}(${s.from.map((f) => f.input ?? f.value).join(', ')})` })) };
}

/** What happens at every step for these inputs: how the sliders are set, and what the marbles should say. */
export function follow({ steps }, answers, variablesOf, values) {
  const known = { ...values };
  return steps.map((s, k) => {
    const own = Object.fromEntries(s.inputs.map((name, i) => [name, s.from[i].value ?? known[s.from[i].input]]));
    const bits = variablesOf(s.machine).map((v) => bitOf(own[v.input], v.bit)), said = answers(s.machine, bits);
    if (k < steps.length - 1) numbersIn(said, s.outputs).forEach((v, i) => { known[s.outputs[i]] = v; });
    return { ...s, bits, values: own, answer: said };
  });
}

/** The numbers in an answer such as "q=3 r=1". */
const numbersIn = (said, outputs) => { const all = said.split(' ').map((p) => p.slice(p.indexOf('=') + 1)).map((p) => (Number.isSafeInteger(Number(p)) ? Number(p) : BigInt(p))); return outputs.map((_, i) => all[i]); };

/**
 * The slow part: find the best machine or chain of machines. `build` is "one",
 * "chain" or "auto", which takes a chain if one machine does not fit or is far
 * larger. The result is plain data, so this can run in a worker.
 */
export function designAll(source, { build = 'auto', ...options } = {}) {
  const program = parse(source);
  let one = null, problem = null, trusted = false;
  // A chain is a better way out than one gigantic machine, so that is tried first.
  const enormous = () => { try { one = design(program, options); } catch (error) { if (!error.tooLarge) throw error; } };
  if (build !== 'chain' || !program.machines.length) {
    try { const analysis = analyze(program); trusted = true; one = design(program, { ...options, huge: !program.machines.length }, analysis); } catch (error) { if (!error.tooLarge || !program.machines.length) throw error; problem = error; }
    if (build === 'one' && problem) { enormous(); if (!one) throw problem; }
  } else try { analyze(program); trusted = true; } catch (error) { if (!error.tooLarge) throw error; }
  let parts = null;
  if (program.machines.length && build !== 'one') {
    try { parts = chainOf(program, { trusted }).programs.map((p) => design(p, options)); } catch (error) {
      if (!(error instanceof NoChain) && !error.tooLarge) throw error;
      if (build === 'chain') throw error.tooLarge ? error : new CompileError(`this cannot be a chain of machines, because ${error.message}`);
      if (problem) enormous();
      if (!one) throw Object.assign(problem, { message: `${problem.message}. It cannot be a chain of smaller machines either, because ${error.message}` });
    }
  }
  const sizes = { one: one?.size ?? null, chain: parts?.reduce((sum, d) => sum + d.size, 0) ?? null };
  return parts && (!one || sizes.chain < WORTH_IT * sizes.one) ? { build: 'chain', diagrams: parts, trusted, sizes } : { build: 'one', diagrams: [one], trusted, sizes };
}

/** Everything about a program that is ready to look at, drop marbles in and print. */
export function compileAll(kernel, source, { build = 'auto', designs, parts, ...options } = {}) {
  designs ??= designAll(source, { build, ...options });
  const program = parse(source);
  if (designs.build === 'one') { const machines = [compile(kernel, program, { ...options, diagram: designs.diagrams[0], parts: parts?.[0] })]; return { designs, program, chain: null, machines, warning: warning(machines) }; }
  const chain = chainOf(program, { trusted: designs.trusted }), machines = chain.programs.map((p, i) => compile(kernel, p, { ...options, diagram: designs.diagrams[i], parts: parts?.[i] }));
  return { designs, program, chain, machines, warning: warning(machines), follow: (values) => follow(chain, (m, bits) => machines[m].answer(bits), (m) => machines[m].variables, values) };
}

/** The values of all inputs, from the bits on the sliders. */
export const valuesOf = (program, variables, bits) => Object.fromEntries(program.inputs.map(({ name }) => [name, inputValue(variables, name, bits)]));
