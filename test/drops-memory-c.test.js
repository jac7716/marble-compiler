import { checkDrops } from './support/physics.js';
checkDrops('as many paddles as allowed', { source: 'input a: 12\noutput a / 5', perInput: 3, seed: 204, memory: true });
checkDrops('sum16', { perInput: 2, seed: 205, memory: true });
