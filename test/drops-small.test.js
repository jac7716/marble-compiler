import { checkDrops } from './support/physics.js';
for (const id of ['adder', 'compare', 'parity', 'majority']) checkDrops(id, { marble: 10, seed: 11 });
