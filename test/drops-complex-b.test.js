import { checkDrops } from './support/physics.js';
for (const id of ['prime', 'tictactoe']) checkDrops(id, { perInput: 4, seed: 14 });
checkDrops('nim', { shape: 'deep', perInput: 4, seed: 14 });
