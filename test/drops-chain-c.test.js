import { checkChain } from './support/chains.js';
checkChain('total', 'machine add\ninput a: 6, b: 6\noutput a + b\nmachine total\ninput c[4]: 4\nvar t = 0\nfor x in c { t = add(t, x) }\noutput t', (v) => v['c[0]'] + v['c[1]'] + v['c[2]'] + v['c[3]'], { build: 'chain' });
