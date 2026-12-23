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
  tictactoe: ({ sq }) => { const won = (...of) => Number(LINES.slice(...of).some((l) => l.every((i) => (sq >> i) % 2))); return `row=${won(0, 3)} column=${won(3, 6)} diagonal=${won(6)}`; },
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
  fizzbuzz: ({ n }) => ({ true: { true: 'FB', false: 'F' }, false: { true: 'B', false: n } })[Number.isInteger(n / 3)][Number.isInteger(n / 5)],
  times: ({ a, b }) => Array(b).fill(a).reduce((x, y) => x + y, 0),
  product: ({ a, b }) => Array(b).fill(a).reduce((x, y) => x + y, 0),
  square: ({ n }) => Array.from({ length: n }, (_, i) => 2 * i + 1).reduce((x, y) => x + y, 0),
  sum: ({ a, b }) => a + b,
  longtimes: ({ a, b }) => Array(b).fill(a).reduce((x, y) => x + y, 0),
  digits: ({ n }) => `tens=${Math.floor(n / 10)} ones=${String(n).at(-1)}`,
  row: ({ cells }) => {
    const next = { 111: '0', 110: '1', 101: '1', 100: '0', '011': '1', '010': '1', '001': '1', '000': '0' }, row = cells.toString(2).padStart(8, '0');
    return [...row].map((_, i) => next[row.at(i - 1) + row[i] + row[(i + 1) % 8]]).join(' ');
  },
  rounds: ({ a, b }) => {
    const wins = ['1,0', '2,1', '0,2'], moves = (n) => n.toString(4).padStart(4, '0');
    return parseInt([...moves(a)].map((x, i) => (wins.includes(`${x},${moves(b)[i]}`) ? 1 : wins.includes(`${moves(b)[i]},${x}`) ? 2 : 0)).join(''), 3);
  },
  sum16: ({ a, b }) => a + b,
  counted: ({ cards }) => ['zeros', 'ones', 'twos', 'threes'].map((name, k) => `${name}=${cards.filter((c) => c === k).length}`).join(' '),
  sum100: ({ a, b }) => BigInt(a) + BigInt(b),
  times9: ({ a, b }) => a * b,
  barcode: ({ code }) => ((3 * code.filter((_, i) => i % 2).reduce((x, y) => x + y) + code.filter((_, i) => i % 2 === 0).reduce((x, y) => x + y)) % 10 ? 'TYPO' : 'OK'),
  prime14: ({ n }) => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return 'NOT PRIME'; return n > 1 ? 'PRIME' : 'NOT PRIME'; },
  vowels: ({ line }) => line.replace(/[^AEIOU]/g, '').length,
  sounds: ({ word }) => new Map([['CAT', 'MEOW'], ['DOG', 'WOOF'], ['COW', 'MOO'], ['PIG', 'OINK']]).get(word) ?? '?',
  secret: ({ word, key }) => word.replace(/[A-Z]/g, (c) => { const at = c.charCodeAt(0) + key; return String.fromCharCode(at > 90 ? at - 26 : at); }) || '_',
  sorted: ({ cards }) => cards.toSorted().join(' '),
  chain: ({ a, b, c, d }) => String((a + b) * (c + d)),
  league: ({ w1, d1, w2, d2 }) => { const x = 3 * w1 + d1, y = 3 * w2 + d2; return x === y ? 'TIE' : x > y ? 'HOME' : 'AWAY'; },
  different: ({ dice }) => new Set(dice).size,
  crc: ({ message }) => {
    // Polynomial division on a string of bits, by x^4 + x + 1.
    const bits = [...(message.toString(2).padStart(16, '0') + '0000')].map(Number);
    for (let i = 0; i < 16; i++) if (bits[i]) [1, 0, 0, 1, 1].forEach((p, k) => { bits[i + k] ^= p; });
    return bits.slice(16).join(' ');
  },
  bigger: ({ a, b }) => ['B', 'TIE', 'A'][Math.sign(a - b) + 1],
};
