import { checkDrops } from './support/physics.js';
for (const id of ['adder', 'majority', 'parity', 'fulladder', 'compare', 'multiply', 'lunch']) checkDrops(id, { seed: 12 });
