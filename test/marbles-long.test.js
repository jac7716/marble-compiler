import { checkMarbles } from './support/marbles.js';
// Numbers with more values than can be listed.
checkMarbles('nine by nine', 'input a: 9, b: 9\noutput a * b');
checkMarbles('difference of 12 bits', 'input a: 12, b: 12\noutput a - b');
checkMarbles('sum of a list', 'input a[3]: 8\noutput sum(a)');
checkMarbles('three letters', 'input w: text[3]\noutput w[2] + w[1] + w[0]');
