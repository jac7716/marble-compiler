// A marble writes the answer on rods, whatever they said before.
import { checkDrops } from './support/physics.js';
checkDrops('four bits', { source: 'input a: 4, b: 4\noutput a + b', perInput: 3, seed: 201, memory: true });
checkDrops('sum', { perInput: 3, seed: 202, memory: true });
