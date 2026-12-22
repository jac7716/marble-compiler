import { checkDrops } from './support/physics.js';
for (const id of ['maze', 'brackets', 'life']) checkDrops(id, { perInput: 5, seed: 17 });
