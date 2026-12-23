# Marble Compiler

Write a program. Get a 3D-printable machine that computes the answer with falling
marbles.

```
machine div7
input n: 16                     # any number up to 65,535
var r = 0
for i in 15 downto 0 {          # long division, one bit at a time
  r = (r * 2 + n[i]) % 7
}
output if r == 0 then "YES" else "NO"
```

That compiles to a two-layer machine, 12 columns wide, with 16 sliders. Others in
[`examples`](examples) find the shortest route between towns, check a password
against its hash, search text, and run a tiny computer whose program is set with
the sliders. With several marbles they add 16-bit numbers, multiply 9 bits by 4, and
check a 16-bit message for errors. Text works too: spell a word on the sliders, and the
marbles land on the letters of the answer.

**[Try it in your browser](https://jac7716.github.io/marble-compiler/)**: write programs,
turn the machine around, pull it apart, watch it run, and export the STL files.
To use it offline, download [`dist/marble-compiler.html`](dist/marble-compiler.html)
and open it.

> **Status:** checked in simulation only. No machine has been printed yet, so
> real tolerances are unproven.

## Write your own

Press **Write your own** on the page, or edit any example. The machine is rebuilt as
you type, and your work is kept in your browser. This program is a pair of scales:

```
input left: 3
input right: 3
if left > right { output "LEFT" }
if left < right { output "RIGHT" }
output "SAME"
```

Mistakes are pointed out by line, with the input that causes them where that
matters ("Division by zero when a=0"). To keep a program as a file, save it as
`name.marble` and use the command line below.

## How it works

| Stage | File | What it does |
| --- | --- | --- |
| Parse | `src/lang.js` | Lexer and recursive-descent parser |
| Analyze | `src/symbolic.js` | Runs the program on all inputs at once, using decision diagrams |
| Chain | `src/chain.js` | Splits a program that uses other programs into separate machines |
| Share out | `src/marbles.js` | Finds ways to split the work between several marbles |
| Optimize | `src/diagram.js` | Searches for the smallest machine, and picks the mechanism and directions of each switch |
| Lay out | `src/layout.js` | Places switches with dynamic programming, routes tracks |
| Shape | `src/geometry.js` | Builds the boards, sliders, rods, wheels and windows as solids |
| Simulate | `src/sim.js` | Rolls marbles over the triangles of those solids, in 3D |
| Show | `app/view.js` | Draws the same triangles with three.js |
| Export | `src/export.js` | Writes STL, ZIP and assembly notes |

**Marbles never have to meet.** Marble logic gates need marbles to arrive at the
right moment. This machine avoids timing completely: each input bit is a slider, and
a marble's path *is* the computation. The bin it reaches is the answer.

**Several marbles when one is not enough.** One marble needs a bin for every possible
answer, and a track for everything it has to remember. So the compiler also tries to
split the work:

- one marble for each output.
- one marble for each digit. With 64 or more possible answers, the answer can be
  written in some base, and each marble is one digit: three places to land make base
  3, ten make base 10. The compiler tries bases 2 to 64 and keeps the smallest
  machine. Four rounds of rock, paper, scissors come out in base 3. Adding two 8-bit
  numbers comes out in base 2, because the sliders are binary: in other bases every
  marble has to remember more.
- one marble for each character, if the answer is a text.
- long multiplication, where each marble does a part and you add up the parts.
- shares of the answers: one marble finds the answer, the others land in bins
  marked "-".

Marbles look the same, so each bin has the letter of its marble and its value, like
`B2`, and the assembly notes say how to put them together, like `9 x A + 3 x B + C`.

Every marble has its own tracks and bins, so they can all be dropped at once. One
marble is used unless more of them make the machine clearly smaller. Big programs gain
the most. There is no limit on marbles except the space for them:

| Program | At most 8 | At most 16 | At most 26 | No limit |
| --- | --- | --- | --- | --- |
| Multiply 9 bits × 4 bits | 156 L | 107 L | 58 L | the same, 18 marbles |
| Add two 16-bit numbers | 307 L | 184 L | 143 L | the same, 17 marbles |
| Multiply 9 bits × 9 bits | does not fit | 738 L | 613 L | 379 L, 27 marbles |
| Add two 32-bit numbers | | | 766 L | 542 L, 33 marbles |
| Multiply 10 bits × 10 bits | | | does not fit | 685 L, 50 marbles |

**Programs that use programs.** A file can hold several machines. The last one is built,
and it can use the ones above it like functions:

```
machine add
input a: 4, b: 4
output a + b

machine product
input a: 4, b: 4, c: 4, d: 4
output add(a, b) * add(c, d)
```

The compiler can merge them into one machine, or make a *chain*: every machine is
built separately, and you set the answer of one on the sliders of the next. A machine
that is used several times is printed once. Setting sliders is work, so a chain is only
chosen if one machine does not fit or would be more than twice as big:

| Program | One machine | Chain |
| --- | --- | --- |
| `(a + b) * (c + d)`, 4 bits each | 589 L | **54 L**, an adder used twice and a multiplier |
| `a² + b²`, 7 bits each | does not fit | **127 L**, a squarer used twice and an adder |
| Add up four 4-bit numbers | 73 L | **19 L**, one adder used four times |
| `(a * b) % 7`, 5 bits each | **37 L** | 53 L |

A chain needs answers that are numbers from 0 up, and every value that goes into a
machine has to be an input, a fixed number or the answer of another machine. A plain
`fn` is always merged in, and costs nothing by itself.

**Switches go four ways.** The machine has two layers of tracks, front and back.
One kind of switch sends the marble forward or backward, the other sends it left
or right. Put together, they read two bits and give the marble four ways out. Most
stations read just one bit.

**Two mechanisms, whichever is smaller.** Forward and backward can be done by a
slider full of 45° chutes, or by a rod with flaps that makes a quarter turn. A flap
takes half the width of a pair of chutes, but all flaps on a rod turn the same way,
so a rod can not treat every path differently. The compiler searches with and
without rods, and only uses them if the machine gets at least 10% smaller.

**More layers for the answers.** Every answer needs a bin of its own. So at the bottom
each layer gets its own row of bins, and one or two *fan sliders* can move the marble further
out, to four or eight layers. The layers end like stairs, so every bin can be read
from the front. More layers are only used if they make the machine at least 10%
smaller:

| Program | Answers | One row of bins | Now |
| --- | --- | --- | --- |
| 3-bit × 3-bit multiply | 26 | 23 L | 8.5 L, 4 layers |
| Square of a 6-bit number | 64 | 46 L | 8.3 L, 4 layers |
| 4-bit × 4-bit multiply | 90 | does not fit | 43 L, 8 layers |
| Square of an 8-bit number | 256 | does not fit | 43 L, 8 layers |

**Decks, for a shape closer to a cube.** Marbles do not share tracks, so they can also
be put behind each other: each deck is a whole two-layer machine, up to eight deep.
Handles outside the frame join the sliders of one bit, so you still set every bit
once. The compiler stacks decks by itself when that saves space. Turn on **Stack into
a cube shape** and it prefers a compact shape over the least space:

| Program | Marbles | Least space (mm) | Cube shape (mm) |
| --- | --- | --- | --- |
| Rule 110, a whole row | 8 | 433 × 44 × 832 | 168 × 196 × 757 |
| Add two 8-bit numbers | 9 | 784 × 42 × 927 | 396 × 119 × 923 |
| Split a number into digits | 4 or 6 | 522 × 42 × 923 | 255 × 119 × 791 |
| Multiply 9 bits × 4 bits | 18 | 612 × 119 × 844 | 374 × 234 × 943 |

Sizes are length (side to side) × width (front to back) × height. Every bit needs its
own row of switches, so machines with many input bits stay tall.

**One slider sets a bit everywhere.** All the chutes, flaps or wedges for a bit on one
deck belong to the same part, so it can switch many tracks and still be one part.

**No truth table.** A 16-bit input has 65,536 cases. Instead of trying each one,
the compiler runs the program once on *functions* of the input bits. Loops are
unrolled, both sides of each `if` are followed, and equal functions are stored
once. Two paths can share a track exactly when their remaining functions match.
Numbers with too many values for that, like the sum of two 16-bit numbers, are kept as
binary digits, with one function for each.

**Layers can cross.** On a flat board only neighbouring paths can merge. Here the
front and back tracks pass over each other freely, so each layer can have its own
order. The next row of switches is the shortest sequence that contains both.

**Less plastic.** Boards are hollow except for a thin rib beside each track.
Compared with the smaller of the two older designs (left/right switches only, flat
or with ramps), for a 16 mm marble:

| Program | Space | Plastic, if solid |
| --- | --- | --- |
| 2-bit adder | 1.6 → 1.1 L | 1,239 → 465 cm³ |
| 6-bit Nim | 2.5 → 1.1 L | 1,891 → 490 cm³ |
| Greatest common divisor, 3 bits each | 12.0 → 7.0 L | 9,701 → 2,240 cm³ |
| Divisible by 7, 16 bits | 82 → 20 L | 69,231 → 6,128 cm³ |
| Days in a month | 1.6 → 1.6 L | 1,204 → 624 cm³ |

Space is the closed machine, without the slider ends. It is not always smaller:
a few programs that were already compact stay about the same or grow a little.

**Wheels, for show.** Turn on **Spinning wheels** for paddle wheels that spin as marbles
pass. They compute nothing, so they are off by default: one
sits at the top beside each marble (about 26 mm more height), and up to eight more go
where there is room anyway. Each has a round bay opposite it, so a marble still gets
past if the wheel is stuck.

**See-through back, or solid.** By default the floor of the back tracks is mostly cut
away, and a clear plate closes it. Turn **See-through back** off, and the download has
one solid back board instead: any filament, no plate, and nothing for the marble to
fall out of.

**Gaps are rules, not guesses.** Early versions jammed in simulation. The causes
became formulas in `dimensions()`: for example, the space inside a chute is
measured square to its slope and includes slider and marble error.

## Language

```
input a: 4, b: 4            # numbers of 1 or more bits
input cards[5]: 2           # a list of five numbers
input word: text[4]         # up to four characters: A to Z and . , ! ? -
let days = [31, 28, 31]     # a value, or a list; [0] * 8 is eight zeros
var seen = {}               # a set; seen |= {x} adds to it
var x = a                   # can change: = += -= *= /= %= ++ --
fn double(n) = n * 2        # or { ... return n }, no recursion
for i in 0 to 7 { }         # or 7 downto 0
for c in cards { }          # or through a set or a text
while x > b { x -= b + 1 }  # up to 1,000 turns
if x > b { } elif x == 0 { } else { }
output if x == 0 then "NONE" else x     # picks the bin and ends the program
output tens = n / 10, ones = n % 10     # several answers
```

Operators: `+ - * / %`, `& | ^ << >>`, `== != < <= > >=`, `and or not`,
`min max abs`. `n[i]` reads one bit of a number. Lists have `len sum min max`, and `x in s`
looks in a list, a set or a text. Sets combine with `| & - ^`. `code("A")` is 1,
`char(1)` is `"A"`, and `+` puts texts together. Lists and texts have a fixed length. More in [`examples`](examples).

The machine is finite, so every step of the program is already carved into the
boards. A `for` loop needs a fixed length. A `while` loop is repeated until no input
needs another turn, and the inputs that finished early simply skip the rest.

## Commands

Needs Node 20 or newer.

```
npm install
npm test
npm run build
node src/cli.js examples/adder.marble -o out
node src/cli.js add.marble times.marble main.marble --build chain -o out
node src/cli.js examples/row.marble --cube --solid-back --wheels -o out
```

The tests check every input of every example against separate plain JavaScript (a spread of
60,000 or more for the few with over 20 bits).
Very long numbers are checked against BigInt, and chains are run from start to end with
what the marbles said at each step. They then drop marbles under random lean, bounce, friction, marble size, slider error
and wheel drag: on every input of small programs, and on enough inputs to use every track
of large ones. They also read the STL bytes back without the geometry library and
check that they are watertight and match the design.

## Limits

- Machines normally have up to 8 decks of 64 columns. If nothing fits, the compiler
  tries up to 40 decks of 512 columns, and the page warns that the result is not
  realistic to print. There is room for 1,000 input bits and any number of marbles, and there is
  no time limit: small programs take seconds, large ones minutes. Adding two 100-bit
  numbers takes about five minutes to find (101 marbles), and longer to build the parts.
- Programs that have to remember too much on the way still do not fit, like multiplying
  two 12-bit numbers, and say so. Splitting them into a chain can help.
- Numbers over 53 bits work with `+ - *`, bit operations, comparisons, `min max abs`, and
  `/ %` by a fixed number.
- A marble cannot move the sliders of the next machine, so you run a chain by hand.
- Text is expensive: every character is five sliders. Sets are small in practice,
  because the marble has to remember what is in them.
- If the answer is split over several marbles, you put it together yourself.
- Big programs make big machines. Divisible by 7 is 1.6 m tall, and most of the
  harder ones are over 50 cm: fine to simulate, but the boards would have to be cut
  into tiles to print.
- The simulation treats all parts as rigid and exactly the designed shape. It does
  not model a slider drifting or a warped print.
- It computes one answer per drop and remembers nothing between drops.

## Ideas for next steps

- Print one, film it, and compare real results with the simulation.
- Memory: a lever the marble flips as it passes, so one drop affects the next.
- Split large boards into tiles that fit a small printer.

Geometry uses [manifold-3d](https://github.com/elalish/manifold) (Apache-2.0) and
the 3D view uses [three.js](https://threejs.org) (MIT). Their licenses are in
`dist/THIRD-PARTY-LICENSES.txt`.
