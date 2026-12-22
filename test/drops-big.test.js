import { checkDrops } from './support/physics.js';
checkDrops('div7', { perInput: 3, seed: 18 });
checkDrops('8-bit divisible by 7', { source: 'input n: 8\nvar r = 0\nfor i in 7 downto 0 {\n r = (r * 2 + n[i]) % 7\n}\noutput r == 0', shape: 'deep', perInput: 3, seed: 18 });
checkDrops('three-bit multiplier', { source: 'input a: 3\ninput b: 3\noutput a * b', perInput: 2, seed: 19 });
checkDrops('8-bit comparison', { source: 'input a: 8\ninput b: 8\noutput if a > b then "A" else if a < b then "B" else "TIE"', perInput: 3, seed: 20 });
