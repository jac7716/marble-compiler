import { checkMarbles } from './support/marbles.js';
import { EXAMPLES } from '../examples/examples.js';

for (const { id, source } of EXAMPLES.filter((e) => e.group === 'Several marbles' || e.id === 'secret')) checkMarbles(id, source);
checkMarbles('difference', 'input a: 6, b: 6\noutput a - b');
checkMarbles('ten bits', 'input a: 10\noutput a');
