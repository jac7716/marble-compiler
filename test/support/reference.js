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
  cpu: ({ program }) => {
    let x = 1;
    for (const op of program.toString(4).padStart(6, '0').split('').reverse()) {
      x = [x, x + 1, 2 * x, x ** 2 + 1][op] % 4;
    }
    return x;
  },
  maze: ({ moves }) => {
    const map = ['######', '#..#.#', '##.#.#', '#...E#', '#.#..#', '######'];
    let r = 1, c = 1;
    for (let i = 0; i < 6 && map[r][c] !== 'E'; i++, moves >>= 2) {
      const [dr, dc] = [[-1, 0], [0, 1], [1, 0], [0, -1]][moves & 3];
      if (map[r + dr][c + dc] !== '#') { r += dr; c += dc; }
    }
    return map[r][c] === 'E' ? 'OUT' : 'LOST';
  },
  brackets: ({ text }) => {
    let s = text.toString(2).padStart(10, '0'), before;
    do { before = s; s = s.replace('10', ''); } while (s !== before);
    return s ? 'BAD' : 'OK';
  },
  life: ({ alive, around }) => {
    const n = around.toString(2).split('').filter((b) => b === '1').length;
    return [3, alive ? 2 : 3].includes(n) ? 'ALIVE' : 'DEAD';
  },
  search: ({ text }) => (text.toString(2).includes('1011') ? 'YES' : 'NO'),
  power: ({ base, exponent }) => Number(BigInt(base) ** BigInt(exponent) % 5n),
  median: ({ a, b, c }) => [a, b, c].sort((x, y) => x - y)[1],
  queens: (q) => (['1302', '2031'].includes(`${q.a}${q.b}${q.c}${q.d}`) ? 'SAFE' : 'NO'),
  roads: ({ open }) => {
    // Try every route that visits no town twice.
    const roads = [[0, 1, 1], [0, 2, 3], [1, 2, 1], [1, 3, 4], [2, 3, 1], [2, 4, 4], [3, 4, 1]].filter((_, i) => (open >> i) % 2);
    const walk = (at, been, length) => (at === 4 ? length : Math.min(...roads.flatMap(([p, q, c]) => [[p, q, c], [q, p, c]]).filter(([p, q]) => p === at && !been.includes(q)).map(([, q, c]) => walk(q, [...been, q], length + c))));
    const best = walk(0, [0], 0);
    return best === Infinity ? 'NONE' : best;
  },
  rule110: ({ cells }) => {
    const next = { 111: '0', 110: '1', 101: '1', 100: '0', '011': '1', '010': '1', '001': '1', '000': '0' };
    let row = cells.toString(2).padStart(7, '0');
    while (row.length > 1) row = Array.from({ length: row.length - 2 }, (_, i) => next[row.slice(i, i + 3)]).join('');
    return row === '1' ? 'ON' : 'OFF';
  },
  lock: ({ code }) => {
    let sum = 3n * 5n ** 12n;
    for (let i = 0; i < 12; i++) sum += (3n * BigInt((code >> i) & 1) + 1n) * 5n ** BigInt(11 - i);
    return sum % 13n === 7n ? 'OPEN' : 'LOCKED';
  },
  logic: ({ x, use }) => {
    const on = (i) => (x >> i) % 2 === 1, off = (i) => !on(i);
    const rules = [on(0) || off(1), off(1) || on(2), on(2) || off(3), on(3) || on(4), off(4) || on(5), off(5) || on(0), off(0) || on(3), on(2) || off(5)];
    return rules.every((r, i) => r || !((use >> i) % 2)) ? 'YES' : 'NO';
  },
};
