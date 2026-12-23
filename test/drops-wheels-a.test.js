import { checkDrops } from './support/physics.js';
// Marbles still get past when there are wheels beside the tracks.
for (const id of ['adder', 'nim', 'days', 'majority']) checkDrops(id, { perInput: 8, seed: 91, wheels: true });
checkDrops('majority', { perInput: 30, seed: 92, wheels: true, marble: 10 });
checkDrops('digits', { perInput: 3, seed: 93, wheels: true, cube: true });
