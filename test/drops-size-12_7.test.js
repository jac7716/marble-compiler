import { checkDrops } from './support/physics.js';
checkDrops('compare', { marble: 12.7, shape: 'flat', perInput: 8, seed: 15 });
checkDrops('nim', { marble: 12.7, shape: 'deep', perInput: 4, seed: 16 });
checkDrops('gcd', { marble: 12.7, shape: 'deep', perInput: 3, seed: 17 });
