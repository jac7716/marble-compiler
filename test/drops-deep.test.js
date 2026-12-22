import { checkDrops } from './support/physics.js';
for (const id of ['adder', 'majority', 'lunch', 'fulladder', 'parity', 'compare', 'multiply']) checkDrops(id, { shape: 'deep', perInput: 10, seed: 12 });
