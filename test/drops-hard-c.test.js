import { checkDrops } from './support/physics.js';
for (const id of ['cpu', 'search']) checkDrops(id, { perInput: 5, seed: 19 });
