import { checkDrops } from './support/physics.js';
// Digits in base 5 and base 10.
checkDrops('base five', { source: 'input a: 4, b: 4, c: 4\noutput (a % 5) * 25 + (b % 5) * 5 + c % 5', perInput: 5, seed: 83 });
checkDrops('base ten', { source: 'input a: 4, b: 4, c: 4\noutput (a % 10) * 100 + (b % 10) * 10 + c % 10', perInput: 5, seed: 84, cube: true });
