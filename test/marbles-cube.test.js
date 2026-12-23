import { checkMarbles } from './support/marbles.js';
import { EXAMPLES } from '../examples/examples.js';

for (const { id, source } of EXAMPLES.filter((e) => e.group === 'Several marbles')) checkMarbles(id, source, { cube: true });
checkMarbles('two texts', 'input a: 4, b: 4\noutput more = if a > b then "A" else "B", sum = a + b', { cube: true });
checkMarbles('eight by eight', 'input a: 8, b: 8\noutput a * b', { cube: true });
