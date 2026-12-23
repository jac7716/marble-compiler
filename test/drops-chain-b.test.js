import { checkChain } from './support/chains.js';
checkChain('gap', 'machine larger\ninput a: 5, b: 5\noutput max(a, b)\nmachine smaller\ninput a: 5, b: 5\noutput min(a, b)\nmachine gap\ninput a: 5, b: 5, c: 5, d: 5\noutput larger(a, b) - smaller(c, d)', (v) => Math.max(v.a, v.b) - Math.min(v.c, v.d));
