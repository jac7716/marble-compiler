import { checkDrops } from './support/physics.js';
for (const id of ['adder', 'lunch', 'multiply']) checkDrops(id, { marble: 25, seed: 13 });
checkDrops('three-bit adder', { source: 'input a: 3\ninput b: 3\noutput a + b', perInput: 5, seed: 14 });
