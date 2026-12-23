import { checkChain } from './support/chains.js';
import { EXAMPLES } from '../examples/examples.js';
checkChain('chain', EXAMPLES.find((e) => e.id === 'chain').source, (v) => (v.a + v.b) * (v.c + v.d));
