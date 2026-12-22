import { checkDrops } from './support/physics.js';
checkDrops('compare', { marble: 25, shape: 'flat', perInput: 8, seed: 15 });
checkDrops('nim', { marble: 25, shape: 'deep', perInput: 4, seed: 16 });
checkDrops('gcd', { marble: 25, shape: 'deep', perInput: 3, seed: 17 });
