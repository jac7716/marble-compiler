import { checkDrops } from './support/physics.js';
for (const id of ['gcd', 'collatz', 'days']) checkDrops(id, { seed: 13 });
