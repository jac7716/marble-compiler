import { checkDrops } from './support/physics.js';
checkDrops('forty bits', { source: 'input a: 40\noutput a / 3', perInput: 1, seed: 206, limit: 8, memory: true });
checkDrops('two answers', { source: 'input a: 12\noutput q = a / 3, r = a % 3', perInput: 3, seed: 207, memory: true });
