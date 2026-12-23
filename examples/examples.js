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
  { id: 'fizzbuzz', start: { n: 45 }, group: 'Many answers', title: 'FizzBuzz', source: `# Multiples of 3 say F, multiples of 5 say B, and multiples of
# both say FB. Every other number says itself.
machine fizzbuzz
input n: 6
if n % 15 == 0 { output "FB" }
if n % 5 == 0 { output "B" }
if n % 3 == 0 { output "F" }
output n
` },
  { id: 'times', start: { a: 6, b: 7 }, group: 'Many answers', title: 'Times table, up to 7 × 7', source: `# All 26 different products, on four layers of answers.
machine times
input a: 3
input b: 3
output a * b
` },
  { id: 'product', start: { a: 13, b: 11 }, group: 'Many answers', title: 'Times table, up to 15 × 15', source: `# 90 different products. With one row of bins this did not fit.
machine product
input a: 4
input b: 4
output a * b
` },
  { id: 'square', start: { n: 200 }, group: 'Many answers', title: 'Square of a number', source: `# 256 different answers, on eight layers.
machine square
input n: 8
output n * n
` },
  { id: 'sum', start: { a: 200, b: 99 }, group: 'Several marbles', title: 'Add two numbers up to 255', source: `# 511 different answers. One marble writes the sum on memory rods, or, with
# rods turned off, each of nine marbles gives one digit.
machine sum
input a: 8
input b: 8
output a + b
` },
  { id: 'rounds', start: { a: 0b00011000, b: 0b10011001 }, group: 'Several marbles', title: 'Rock, paper, scissors in base 3', source: `# Four rounds: 0 rock, 1 paper, 2 scissors, 3 no move (a tie).
# The result is a number with four digits in base 3, one for
# each round: 0 for a tie, 1 if a wins, 2 if b wins.
machine rounds
input a: 8
input b: 8
var result = 0
for r in 3 downto 0 {
  let x = a[2 * r] + 2 * a[2 * r + 1]
  let y = b[2 * r] + 2 * b[2 * r + 1]
  let round = if x == 3 or y == 3 then 0 else (x - y + 3) % 3
  result = result * 3 + round
}
output result
` },
  { id: 'longtimes', start: { a: 365, b: 12 }, group: 'Several marbles', title: 'Multiply up to 511 × 15', source: `# Too much for one marble, so this does long multiplication: each
# marble multiplies one piece of a by one piece of b.
machine longtimes
input a: 9
input b: 4
output a * b
` },
  { id: 'digits', start: { n: 137 }, group: 'Several marbles', title: 'Split a number into tens and ones', source: `# 137 is 13 tens and 7 ones.
machine digits
input n: 8
output tens = n / 10, ones = n % 10
` },
  { id: 'row', start: { cells: 38 }, group: 'Several marbles', title: 'Rule 110, a whole row', source: `# One step of a cellular automaton that can compute anything a
# computer can. Eight cells in a ring, one marble for each.
machine row
input cells: 8
let rule = 110
fn next(i) = rule[4 * cells[(i + 1) % 8] + 2 * cells[i] + cells[(i + 7) % 8]]
output next(7), next(6), next(5), next(4), next(3), next(2), next(1), next(0)
` },
  { id: 'crc', start: { message: 51966 }, group: 'Several marbles', title: 'Error check for a 16-bit message', source: `# A cyclic redundancy check, as used in networks and on disks.
# Four marbles give the four check bits.
machine crc
input message: 16
var crc = 0
for i in 15 downto 0 {
  let top = crc[3] ^ message[i]
  crc = crc * 2 % 16
  if top { crc = crc ^ 3 }
}
output crc[3], crc[2], crc[1], crc[0]
` },
  { id: 'sum16', start: { a: 54321, b: 11111 }, group: 'Several marbles', title: 'Add two numbers up to 65,535', source: `# 131,071 different answers, written on memory rods by one marble, or given
# digit by digit by 17 marbles if rods are turned off.
machine sum16
input a: 16
input b: 16
output a + b
` },
  { id: 'tictactoe', start: { sq: 273 }, group: 'Several marbles', title: 'Tic-tac-toe winner', source: `# Each switch is one square: 1 means X is there. How has X won?
# A marble for each way to win: smaller and faster than one marble for all.
machine tictactoe
input sq: 9
fn line(x, y, z) = if sq[x] and sq[y] and sq[z] then 1 else 0
fn across(i) = line(3 * i, 3 * i + 1, 3 * i + 2)
fn down(i) = line(i, i + 3, i + 6)
let rows = across(0) + across(1) + across(2)
let columns = down(0) + down(1) + down(2)
let diagonals = line(0, 4, 8) + line(2, 4, 6)
output row = rows > 0, column = columns > 0, diagonal = diagonals > 0
` },
  { id: 'counted', start: { cards: [3, 1, 2, 0, 3, 3, 1, 2] }, group: 'Several marbles', title: 'Sort eight cards by counting', source: `# Each marble counts the cards of one kind. Lay down that many zeros, ones,
# twos and threes, and the cards are sorted. "Sort a list" uses one marble that
# has to remember the whole list, and does not even fit with eight cards.
machine counted
input cards[8]: 2
var count = [0] * 4
for c in cards { count[c] += 1 }
output zeros = count[0], ones = count[1], twos = count[2], threes = count[3]
` },
  { id: 'sounds', start: { word: 'CAT' }, group: 'Lists, sets and text', title: 'What does the animal say?', source: `# Text in, text out. Try CAT, DOG, COW or PIG.
machine sounds
input word: text[3]
if word == "CAT" { output "MEOW" }
if word == "DOG" { output "WOOF" }
if word == "COW" { output "MOO" }
if word == "PIG" { output "OINK" }
output "?"
` },
  { id: 'secret', start: { word: 'HI', key: 3 }, group: 'Lists, sets and text', title: 'Secret message', source: `# A Caesar cipher: every letter moves up by the key.
# Each marble gives one letter of the result.
machine secret
input word: text[2]
input key: 2
var out = word
for i in 0 to 1 {
  if word[i] in "ABCDEFGHIJKLMNOPQRSTUVWXYZ" {
    out[i] = char((code(word[i]) - 1 + key) % 26 + 1)
  }
}
output out
` },
  { id: 'sorted', start: { cards: [3, 1, 2, 0] }, group: 'Lists, sets and text', title: 'Sort a list', source: `# Bubble sort. The marble lands on the whole sorted list.
machine sorted
input cards[4]: 2
for last in 2 downto 0 {
  for i in 0 to last {
    if cards[i] > cards[i + 1] {
      let bigger = cards[i]
      cards[i] = cards[i + 1]
      cards[i + 1] = bigger
    }
  }
}
output cards[0], cards[1], cards[2], cards[3]
` },
  { id: 'different', start: { dice: [1, 5, 1] }, group: 'Lists, sets and text', title: 'How many different numbers?', source: `# A set keeps every number only once.
machine different
input dice[3]: 3
var seen = {}
for d in dice { seen |= {d} }
output len(seen)
` },
  { id: 'chain', start: { a: 3, b: 5, c: 2, d: 7 }, group: 'Programs that use programs', title: 'Add, then multiply', source: `# As one machine this would be ten times as big. So it becomes a small
# adder that is used twice, and a machine that multiplies.
machine add
input a: 4, b: 4
output a + b

machine chain
input a: 4, b: 4, c: 4, d: 4
output add(a, b) * add(c, d)
` },
  { id: 'league', start: { w1: 3, d1: 1, w2: 2, d2: 3 }, group: 'Programs that use programs', title: 'Who is ahead?', source: `# Two results of the first program go into the second one.
# This is small, so everything fits in one machine.
machine points
input wins: 2, draws: 2
output wins * 3 + draws

machine leader
input home: 4, away: 4
if home == away { output "TIE" }
output if home > away then "HOME" else "AWAY"

machine league
input w1: 2, d1: 2
input w2: 2, d2: 2
output leader(points(w1, d1), points(w2, d2))
` },
  { id: 'bigger', start: { a: 40000, b: 39999 }, group: 'Hard', title: 'Compare two numbers up to 65,535', source: `# 32 input bits: over four billion different inputs.
machine bigger
input a: 16
input b: 16
output if a > b then "A" else if a < b then "B" else "TIE"
` },
  { id: 'sum100', start: { a: 999999999999999999999999999999n, b: 1n }, group: 'Showcase (very large)', title: 'Add two 100-bit numbers', source: `# Numbers of up to 30 digits. One marble, 200 sliders and 101 memory rods, in a
# machine about 14 m tall and only 8 cm wide. It takes a while to build here.
machine sum100
input a: 100
input b: 100
output a + b
` },
  { id: 'times9', start: { a: 365, b: 24 }, group: 'Showcase (very large)', title: 'Multiply 2 9-bit numbers', source: `# Long multiplication by 27 marbles on seven decks. Every marble does a part
# of the work, and you add up what they say.
machine times9
input a: 9
input b: 9
output a * b
` },
  { id: 'barcode', start: { code: [4, 0, 0, 6, 3, 8, 1, 3, 3, 3, 9, 3, 1] }, group: 'Showcase (very large)', title: 'Check a product barcode', source: `# Set the 13 digits below any barcode. Shops use this sum to catch typing
# mistakes: every second digit counts three times, and the total has to end in 0.
machine barcode
input code[13]: 4
var sum = 0
for i in 0 to 12 {
  sum = (sum + code[i] * (if i % 2 == 0 then 1 else 3)) % 10
}
output if sum == 0 then "OK" else "TYPO"
` },
  { id: 'prime14', start: { n: 16381 }, group: 'Showcase (very large)', title: 'Check primes up to 16383', source: `# If n is not prime, one of these primes divides it. The numbers are shared out
# between 32 marbles: each one only knows the primes in its own stretch of 512.
machine prime14
input n: 14
var prime = n >= 2
for d in [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53,
          59, 61, 67, 71, 73, 79, 83, 89, 97, 101, 103, 107, 109, 113, 127] {
  if n > d and n % d == 0 { prime = 0 }
}
output if prime then "PRIME" else "NOT PRIME"
` },
  { id: 'vowels', start: { line: 'MARBLES ROLL' }, group: 'Showcase (very large)', title: 'Count the vowels in a sentence', source: `# Up to 12 letters, which is 60 sliders. The machine is 6 m tall.
# It takes a while to build here.
machine vowels
input line: text[12]
var n = 0
for letter in line { if letter in "AEIOU" { n += 1 } }
output n
` },
];
