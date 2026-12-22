import { checkDrops } from './support/physics.js';
for (const id of ['adder', 'majority', 'lunch', 'fulladder', 'parity', 'compare', 'multiply']) checkDrops(id, { perInput: 15, seed: 11 });
