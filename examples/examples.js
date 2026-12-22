export const EXAMPLES = [
  { id: 'adder', start: { a: 2, b: 1 }, group: 'Simple', title: 'Adder', source: `# The marble lands on the sum.
machine adder
input a: 2
input b: 2
output a + b
` },
  { id: 'majority', start: { ann: 1, cy: 1 }, group: 'Simple', title: 'Majority vote', source: `# Three people vote. Does the motion pass?
machine vote
input ann, bob, cy
output if ann + bob + cy >= 2 then "PASS" else "FAIL"
` },
  { id: 'lunch', start: { cold: 1 }, group: 'Simple', title: 'What to eat', source: `# Any decision can be a machine.
machine lunch
input broke, tired, cold
output if broke then (if tired then "TOAST" else "RICE")
       else if cold then "RAMEN"
       else if tired then "PIZZA" else "TACOS"
` },
  { id: 'fulladder', start: { a: 1, cin: 1 }, group: 'Simple', title: 'Full adder', source: `# The building block of every CPU's arithmetic unit.
machine fulladder
input a, b, cin
let half = a ^ b
output c = a & b | half & cin, s = half ^ cin
` },
  { id: 'parity', start: { b: 1 }, group: 'Simple', title: 'Parity check', source: `# Is an odd number of switches on?
machine parity
input a, b, c, d
output if a ^ b ^ c ^ d then "ODD" else "EVEN"
` },
  { id: 'compare', start: { a: 2, b: 1 }, group: 'Simple', title: 'Compare two numbers', source: `machine compare
input a: 2
input b: 2
output if a > b then "A" else if a < b then "B" else "TIE"
` },
  { id: 'multiply', start: { a: 3, b: 2 }, group: 'Simple', title: 'Multiplier', source: `machine multiply
input a: 2
input b: 2
output a * b
` },
  { id: 'div7', start: { n: 2023 }, group: 'Complex', title: 'Divisible by 7', source: `# Long division, one bit at a time. The lane the marble
# is in is the remainder so far.
machine div7
input n: 16
var r = 0
for i in 15 downto 0 {
  r = (r * 2 + n[i]) % 7
}
output if r == 0 then "YES" else "NO"
` },
  { id: 'checksum', start: { a: 3, b: 4, c: 1 }, group: 'Complex', title: 'Checksum', source: `# A tiny version of the check digit on a bank card.
machine checksum
input a: 3
input b: 3
input c: 3
output (a * b + c) % 5
` },
  { id: 'gcd', start: { a: 6, b: 4 }, group: 'Complex', title: 'Greatest common divisor', source: `# Euclid's algorithm, about 300 BC.
machine gcd
input a: 3
input b: 3
var x = a
var y = b
for step in 1 to 5 {
  if y != 0 {
    let rest = x % y
    x = y
    y = rest
  }
}
output x
` },
  { id: 'collatz', start: { n: 7 }, group: 'Complex', title: 'Collatz steps', source: `# Halve it if even, else triple it and add one.
# How many steps until it reaches 1?
machine collatz
input n: 4
var x = n
var steps = 0
for i in 1 to 20 {
  if x > 1 {
    if x % 2 == 0 { x = x / 2 } else { x = 3 * x + 1 }
    steps += 1
  }
}
output steps
` },
  { id: 'prime', start: { n: 13 }, group: 'Complex', title: 'Prime numbers', source: `# Tries every possible divisor.
machine prime
input n: 6
var prime = n >= 2
for d in 2 to 7 {
  if n > d and n % d == 0 { prime = 0 }
}
output if prime then "PRIME" else "NO"
` },
  { id: 'tictactoe', start: { sq: 273 }, group: 'Complex', title: 'Tic-tac-toe winner', source: `# Each switch is one square: 1 means X is there.
# Has X won?
machine tictactoe
input sq: 9
fn line(x, y, z) = sq[x] and sq[y] and sq[z]
var win = line(0, 4, 8) or line(2, 4, 6)
for i in 0 to 2 {
  win = win or line(3 * i, 3 * i + 1, 3 * i + 2)
  win = win or line(i, i + 3, i + 6)
}
output if win then "X WINS" else "NO"
` },
  { id: 'nim', start: { a: 1, b: 2, c: 2 }, group: 'Complex', title: 'Nim', source: `# Three piles of up to 3 stones. Take any number from one
# pile; whoever takes the last stone wins. Your turn:
# can you force a win?
machine nim
input a: 2
input b: 2
input c: 2
output if a ^ b ^ c then "WIN" else "LOSE"
` },
  { id: 'days', start: { month: 2, leap: 1 }, group: 'Complex', title: 'Days in a month', source: `machine days
input month: 4
input leap
let days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
output if month < 1 or month > 12 then "NONE"
       else if month == 2 and leap then 29
       else days[month - 1]
` },
  { id: 'cpu', start: { program: 1901 }, group: 'Hard', title: 'Tiny computer', source: `# A computer you program with the sliders. Each instruction
# is two bits, and works on one number from 0 to 3:
#   0 nothing   1 add one   2 double   3 square, add one
# Anything past 3 starts again from 0.
machine cpu
input program: 12
var x = 1
for step in 0 to 5 {
  let op = program[2 * step + 1] * 2 + program[2 * step]
  if op == 1 { x = x + 1 }
  else if op == 2 { x = x * 2 }
  else if op == 3 { x = x * x + 1 }
  x = x % 4
}
output x
` },
  { id: 'maze', start: { moves: 361 }, group: 'Hard', title: 'Maze', source: `# Six moves through a 4 by 4 maze, two bits each:
# 0 up, 1 right, 2 down, 3 left. Bumping into a wall wastes
# the move. Do you get from the top left to the exit?
#
#   S . # .      # is a wall
#   # . # .
#   . . . E      E is the exit
#   . # . .
machine maze
input moves: 12
let wall = [0, 0, 1, 0,
            1, 0, 1, 0,
            0, 0, 0, 0,
            0, 1, 0, 0]
let exit = 11
var at = 0
for i in 0 to 5 {
  let go = moves[2 * i + 1] * 2 + moves[2 * i]
  let row = at / 4
  let col = at % 4
  var next = at
  if go == 0 and row > 0 { next = at - 4 }
  if go == 1 and col < 3 { next = at + 1 }
  if go == 2 and row < 3 { next = at + 4 }
  if go == 3 and col > 0 { next = at - 1 }
  if at != exit and not wall[next] { at = next }
}
output if at == exit then "OUT" else "LOST"
` },
  { id: 'brackets', start: { text: 0b1101001100 }, group: 'Hard', title: 'Balanced brackets', source: `# 1 is an opening bracket and 0 a closing one, read from the
# left. Does every bracket have a partner?
machine brackets
input text: 10
var depth = 0
var broken = 0
for i in 9 downto 0 {
  if text[i] { depth += 1 }
  else if depth == 0 { broken = 1 }
  else { depth -= 1 }
}
output if depth == 0 and not broken then "OK" else "BAD"
` },
  { id: 'life', start: { alive: 1, around: 0b01000110 }, group: 'Hard', title: 'Game of Life', source: `# One cell of Conway's Game of Life. Set the cell and its
# eight neighbours. Is it alive in the next generation?
machine life
input alive
input around: 8
var count = 0
for i in 0 to 7 { count += around[i] }
output if count == 3 or alive and count == 2 then "ALIVE" else "DEAD"
` },
  { id: 'search', start: { text: 0b010110110010 }, group: 'Hard', title: 'Text search', source: `# Does 1011 appear anywhere in the text?
# This is the Knuth-Morris-Pratt algorithm: \`seen\` is how much
# of the pattern matches so far, so no bit is read twice.
machine search
input text: 12
let pattern = [1, 0, 1, 1]
let back = [0, 0, 0, 1]
var seen = 0
var found = 0
for i in 11 downto 0 {
  for again in 1 to 2 {
    if seen > 0 and text[i] != pattern[seen] { seen = back[seen] }
  }
  if text[i] == pattern[seen] { seen += 1 }
  if seen == 4 {
    found = 1
    seen = 0
  }
}
output if found then "YES" else "NO"
` },
  { id: 'power', start: { base: 3, exponent: 13 }, group: 'Hard', title: 'Modular power', source: `# base to the power of exponent, modulo 5, by repeated
# squaring. The same method, with huge numbers, is behind RSA.
machine power
input base: 3
input exponent: 5
var result = 1
var square = base % 5
for i in 0 to 4 {
  if exponent[i] { result = result * square % 5 }
  square = square * square % 5
}
output result
` },
  { id: 'median', start: { a: 3, b: 0, c: 2 }, group: 'Hard', title: 'Sort three numbers', source: `# Bubble sort. The marble lands on the middle number.
machine median
input a: 2
input b: 2
input c: 2
var list = [a, b, c]
for pass in 1 to 2 {
  for i in 0 to 1 {
    if list[i] > list[i + 1] {
      let swap = list[i]
      list[i] = list[i + 1]
      list[i + 1] = swap
    }
  }
}
output list[1]
` },
  { id: 'queens', start: { a: 1, b: 3, c: 0, d: 2 }, group: 'Hard', title: 'Four queens', source: `# One queen in each row of a 4 by 4 board. The inputs say
# which column each is in. Is every queen safe?
machine queens
input a: 2
input b: 2
input c: 2
input d: 2
let queen = [a, b, c, d]
var clash = 0
for i in 0 to 2 {
  for j in i + 1 to 3 {
    if queen[i] == queen[j] or abs(queen[i] - queen[j]) == j - i { clash = 1 }
  }
}
output if clash then "NO" else "SAFE"
` },
  { id: 'roads', start: { open: 127 }, group: 'Hard', title: 'Shortest route', source: `# Seven roads join five towns. Open some of them: how long is
# the shortest way from town 0 to town 4? (Bellman-Ford)
machine roads
input open: 7
let from = [0, 0, 1, 1, 2, 2, 3]
let ends = [1, 2, 2, 3, 3, 4, 4]
let cost = [1, 3, 1, 4, 1, 4, 1]
var far = [0, 15, 15, 15, 15]
for round in 1 to 4 {
  for i in 0 to 6 {
    if open[i] {
      far[ends[i]] = min(far[ends[i]], far[from[i]] + cost[i])
      far[from[i]] = min(far[from[i]], far[ends[i]] + cost[i])
    }
  }
}
output if far[4] == 15 then "NONE" else far[4]
` },
  { id: 'rule110', start: { cells: 8 }, group: 'Hard', title: 'Rule 110', source: `# Seven cells in a row, each on or off. A cell's next state
# depends on itself and its two neighbours. This rule is known
# to be able to compute anything. Is the middle cell on after
# three steps?
machine rule110
input cells: 7
let rule = 110
var row = cells
for step in 1 to 3 {
  var next = 0
  for i in 1 to 5 {
    let around = (row >> (i - 1)) & 7
    next = next | (rule[around] << i)
  }
  row = next
}
output if row[3] then "ON" else "OFF"
` },
  { id: 'lock', start: { code: 2432 }, group: 'Hard', title: 'Password lock', source: `# Scrambles a 12-bit code into a number from 0 to 12: a toy
# version of how websites store passwords. The lock never holds
# the code itself, only the scrambled number.
machine lock
input code: 12
var hash = 3
for i in 0 to 11 {
  hash = (hash * 5 + code[i] * 3 + 1) % 13
}
output if hash == 7 then "OPEN" else "LOCKED"
` },
  { id: 'logic', start: { x: 63, use: 255 }, group: 'Hard', title: 'Logic puzzle checker', source: `# Six switches x, and eight rules you can turn on or off. Each
# rule says: switch a is p, or switch b is q (or both).
# Are all the rules in use satisfied? (2-SAT)
machine logic
input x: 6
input use: 8
let a = [0, 1, 2, 3, 4, 5, 0, 2]
let p = [1, 0, 1, 1, 0, 0, 0, 1]
let b = [1, 2, 3, 4, 5, 0, 3, 5]
let q = [0, 1, 0, 1, 1, 1, 1, 0]
var ok = 1
for i in 0 to 7 {
  if use[i] and x[a[i]] != p[i] and x[b[i]] != q[i] { ok = 0 }
}
output if ok then "YES" else "NO"
` },
];
