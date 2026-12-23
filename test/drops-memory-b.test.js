import { checkDrops } from './support/physics.js';
for (const marble of [16, 25]) checkDrops('other sizes', { source: 'input a: 6, b: 6\noutput a - b', marble, perInput: 4, seed: 203, memory: true });
