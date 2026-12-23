import { checkDrops } from './support/physics.js';
checkDrops('row', { perInput: 3, seed: 68, cube: true, marble: 25 });
checkDrops('times', { perInput: 3, seed: 69, cube: true });
checkDrops('digits', { perInput: 3, seed: 70, marble: 12.7, cube: true });
