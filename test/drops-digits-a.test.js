import { checkDrops } from './support/physics.js';
// Each marble is a digit: in base 3, and in base 3 with other sizes.
checkDrops('rounds', { perInput: 5, seed: 81 });
checkDrops('rounds', { perInput: 3, seed: 82, marble: 10 });
