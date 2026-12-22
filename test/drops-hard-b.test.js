import { checkDrops } from './support/physics.js';
for (const id of ['median', 'power']) checkDrops(id, { perInput: 5, seed: 18 });
