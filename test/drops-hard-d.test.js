import { checkDrops } from './support/physics.js';
for (const id of ['queens', 'rule110', 'roads']) checkDrops(id, { perInput: 5, seed: 23 });
