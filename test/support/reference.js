// The right answers, worked out in plain JavaScript without the compiler.
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const REFERENCE = {
  adder: ({ a, b }) => a + b,
  majority: ({ ann, bob, cy }) => ([ann, bob, cy].filter(Boolean).length > 1 ? 'PASS' : 'FAIL'),
  lunch: ({ broke, tired, cold }) => (broke ? ['RICE', 'TOAST'][tired] : cold ? 'RAMEN' : ['TACOS', 'PIZZA'][tired]),
  fulladder: ({ a, b, cin }) => `c=${(a + b + cin) >> 1} s=${(a + b + cin) % 2}`,
  parity: ({ a, b, c, d }) => ['EVEN', 'ODD'][(a + b + c + d) % 2],
  compare: ({ a, b }) => ['B', 'TIE', 'A'][Math.sign(a - b) + 1],
  multiply: ({ a, b }) => a * b,
  div7: ({ n }) => (Number.isInteger(n / 7) ? 'YES' : 'NO'),
  checksum: ({ a, b, c }) => { let s = a * b + c; while (s >= 5) s -= 5; return s; },
  gcd: ({ a, b }) => gcd(a, b),
  collatz: ({ n }) => { let s = 0; for (; n > 1; s++) n = n % 2 ? 3 * n + 1 : n / 2; return s; },
  prime: ({ n }) => ([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61].includes(n) ? 'PRIME' : 'NO'),
  tictactoe: ({ sq }) => (LINES.some((l) => l.every((i) => (sq >> i) % 2)) ? 'X WINS' : 'NO'),
  nim: ({ a, b, c }) => {
    // Really play it out: a position wins if some move leaves a losing one.
    const wins = (...p) => p.some((n, i) => Array.from({ length: n }, (_, k) => p.map((q, j) => (j === i ? k : q))).some((next) => !wins(...next)));
    return wins(a, b, c) ? 'WIN' : 'LOSE';
  },
  days: ({ month, leap }) => (month < 1 || month > 12 ? 'NONE' : new Date(leap ? 2024 : 2023, month, 0).getDate()),
};
