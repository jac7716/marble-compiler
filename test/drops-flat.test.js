import { checkDrops } from './support/physics.js';
for (const id of ['adder', 'majority', 'lunch', 'fulladder', 'parity', 'compare', 'multiply']) checkDrops(id, { shape: 'flat', perInput: 10, seed: 11 });
