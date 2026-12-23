// The rods of one machine say what goes into the next one.
import { checkChain } from './support/chains.js';
checkChain('sums with memory', 'machine add\ninput a: 8, b: 8\noutput a + b\nmachine total\ninput p: 7, q: 7, r: 7\noutput add(add(p, q), r)', (v) => v.p + v.q + v.r, { runs: 8, build: 'chain', memory: true });
