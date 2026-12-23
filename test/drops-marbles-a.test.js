import { checkDrops } from './support/physics.js';
// Several marbles at once, on one deck or many.
checkDrops('sum', { perInput: 3, seed: 61 });
checkDrops('digits', { perInput: 4, seed: 62, cube: true });
