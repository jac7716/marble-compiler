import { checkDrops } from './support/physics.js';
for (const id of ['gcd', 'collatz']) checkDrops(id, { seed: 13 });
checkDrops('days', { shape: 'deep', seed: 13 });
checkDrops('checksum', { perInput: 3, seed: 13 });
