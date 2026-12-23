import { checkDrops } from './support/physics.js';
// Programs as people type them, with early outputs and a while loop.
checkDrops('scales', { source: 'input left: 3\ninput right: 3\nif left > right { output "LEFT" }\nif left < right { output "RIGHT" }\noutput "SAME"', seed: 31 });
checkDrops('halving', { source: 'input n: 4\nvar steps = 0\nwhile n > 0 { n = n / 2; steps++ }\nif steps > 3 { output "BIG" }\noutput steps', seed: 32 });
