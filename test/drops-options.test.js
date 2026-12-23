import { checkDrops } from './support/physics.js';
// Without the clear plate.
for (const id of ['adder', 'nim', 'days']) {
  checkDrops(id, { perInput: 6, seed: 71, clear: false });
}
// Shares: only one marble has the answer.
checkDrops('shared', { source: 'input a: 4\ninput b: 3\noutput a * b', perInput: 3, seed: 73, cube: true });
