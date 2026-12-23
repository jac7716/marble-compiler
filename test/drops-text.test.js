import { checkDrops } from './support/physics.js';
// Lists, sets and text.
for (const id of ['sounds', 'different', 'sorted']) checkDrops(id, { perInput: 3, seed: 103 });
