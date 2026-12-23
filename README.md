# Marble Compiler

![A program that checks brackets on the left, and the marble machine it became on the right, pulled apart into its layers](docs/screenshot.webp)

This turns small programs into marble runs you can 3D print. You set the inputs with
sliders, drop a marble, and it lands on the answer.

```
machine div7
input n: 16                     # any number up to 65,535
var r = 0
for i in 15 downto 0 {          # long division, one bit at a time
  r = (r * 2 + n[i]) % 7
}
output if r == 0 then "YES" else "NO"
```

**[Try it in your browser](https://jac7716.github.io/marble-compiler/)**, or download
[`dist/marble-compiler.html`](dist/marble-compiler.html) and open it offline.

Nothing has been printed yet. Every machine is tested in a 3D physics simulation, but
real tolerances are unproven, so start with something small.

## How it works

There are no logic gates. Marble gates need two marbles to arrive at the same moment,
which is hard to get right, so here the marble's *position* is the state of the program.
Every input bit is a slider across the whole machine. As the marble falls past it, the
slider sends it forward or backward, or left or right. The bin at the bottom is the answer.

That makes compiling a search for the smallest decision diagram that can also be built:

1. **Run the program on every input at once.** Values are functions of the input bits,
   stored as decision diagrams. Loops are unrolled and both sides of an `if` are followed.
2. **Find an order for the bits.** Two paths can share a track if the rest of the program
   does the same for both. A different order gives a different size, so it tries thousands.
3. **Lay it out.** Dynamic programming places the switches and routes the tracks between them.
   The tracks have two layers, so paths can cross.
4. **Build the parts** as solids, which become the STL files.
5. **Drop marbles** on those same triangles, with random tilt, bounce, friction, marble size
   and slider error.

| File | |
| --- | --- |
| `src/lang.js` | Lexer and parser |
| `src/symbolic.js` | Decision diagrams, and running a program on them |
| `src/diagram.js` | Searches for the smallest machine |
| `src/marbles.js` | Splits the work between marbles |
| `src/memory.js` | Decides what goes on memory rods |
| `src/chain.js` | Splits a program into several machines |
| `src/layout.js` | Places switches and routes tracks |
| `src/geometry.js` | Solid parts |
| `src/sim.js` | Physics |
| `src/export.js` | STL, ZIP and assembly notes |
| `app/` | The page |

## Making big programs fit

One marble needs a track for everything the program has to remember, and a bin for every
answer. That gets out of hand fast, so there are a few ways around it. The compiler only
uses one if it makes the machine clearly smaller.

### Several marbles

Each marble works out part of the answer: one output, one digit, one letter of a text, or
one part of a long multiplication. Yes-or-no questions can be split too. Each marble gets
its own stretch of the inputs, and only the one that knows the answer says it.

| Program | One marble | Several |
| --- | --- | --- |
| Multiply 9 bits × 9 bits | does not fit | 379 L, 27 marbles |
| Is a 12-bit number prime? | 4,745 L | 720 L, 8 marbles |

Sometimes the program has to be written for it. Sorting cards is hopeless if one marble has to
remember the whole list. Counting how many there are of each card gives the same answer, and four
marbles can do that:

| Cards from 0 to 3 | Whole list, one marble | Counts, four marbles |
| --- | --- | --- |
| 4 | 38 L | 9.1 L |
| 6 | 3,243 L | 20 L |
| 8 | does not fit | 34 L |

### Memory rods

A memory rod lies across the machine between the front and back tracks, with paddles on both sides
and a heavy block on the end. A marble in front tips it one way, a marble at the back the other
way, and it stays there. Once a bit is on a rod the marble can forget it, so an adder only has
to remember the carry. You read the answer off the blocks in binary.

| Program | Without rods | With rods |
| --- | --- | --- |
| Add two 8-bit numbers | 29 L | 3.6 L |
| Add two 16-bit numbers | 143 L | 6.9 L |
| Add two 64-bit numbers | 2,183 L | 27 L |
| Multiply a 12-bit number by 5 | 258 L | 23 L |

One bad rod spoils the answer, so you can turn them off. The first version swung 90 degrees, and
about 1 in 5,000 tips bounced off its peg and all the way back. Now rods swing 110 degrees, so
bouncing back takes about 45% more energy, and each block is sized and angled to balance the paddles
on its own rod. In 130,000 simulated tips, none failed. At 120 degrees the marbles start to jam.

Rods need glass marbles of 16 mm or more. Steel ones hit too hard, and small ones bounce the
rods too easily. Print the blocks solid.

### Decks and layers

Marbles never share a track, so machines can be stacked up to eight deep, with handles that move
the sliders of all decks together. **Stack into a cube shape** does this more often. At the
bottom, answers can spread over up to eight layers of bins, set out like stairs.

### Chains

A file can hold several programs. The last one is built, and can call the others like functions:

```
machine add
input a: 4, b: 4
output a + b

machine product
input a: 4, b: 4, c: 4, d: 4
output add(a, b) * add(c, d)
```

This becomes one machine, or several where you carry the answer from one to the next by hand.
Since that is work, it has to be less than half the size: here 53 L instead of 601 L.

## Speed

**Optimize for speed** looks for the shortest fall instead of the smallest machine. Shorter machines
are usually faster, but slopes slow a marble down, and every switch and rod costs time. The
estimate is within about 10% of the simulation.

| Program | Smallest | Fastest |
| --- | --- | --- |
| Greatest common divisor, 3 bits each | 1.1 s, 7.3 L | 0.9 s, 13 L |
| Divisible by 7, 16 bits | 3.3 s, 21 L | 2.3 s, 31 L |
| Add two 8-bit numbers | 3.4 s, 4.1 L | 2.1 s, 57 L |

## How far it goes

These are in the **Showcase** menu. They are for the simulation, not for a printer.
To see what happens inside, turn on **Highlight the marbles** and drag **Fade layers**.

| Program | Sliders | Machine |
| --- | --- | --- |
| Add two 100-bit numbers | 200 | 14 m tall, 101 memory rods, 44 s to fall |
| Multiply 2 9-bit numbers | 18 | 27 marbles on 7 decks |
| Check primes up to 16383 | 14 | 32 marbles on 16 decks, 5.8 m tall, 2 million triangles |
| Check a product barcode | 52 | 7.5 m tall |
| Count the vowels in 12 letters | 60 | 6.1 m tall |

The prime checker stops at 14 bits because every extra bit makes it about four times bigger.

There is no fixed limit on time or marbles, and inputs can have up to 1,000 bits. If nothing normal fits,
the compiler tries up to 40 decks of 512 columns before it gives up.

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

Operators: `+ - * / %`, `& | ^ << >>`, `== != < <= > >=`, `and or not`, `min max abs`.
`n[i]` reads one bit. Lists have `len sum min max`, and `x in s` looks in a list, set or
text. Sets combine with `| & - ^`. `code("A")` is 1, `char(1)` is `"A"`, and `+` joins texts.

There are more programs in [`examples`](examples).

## Running it yourself

Needs Node 20 or newer.

```
npm install
npm run build
npm test
node src/cli.js examples/adder.marble -o out
```

`node src/cli.js --help` lists the options. The tests compare every example with plain JavaScript, drop
marbles until every track has been used, and check that the STL files are watertight. The full set takes
a while.

## Known problems

- Tall machines have to be cut into tiles to print, and there is no tool for that yet.
- Multiplying two 12-bit numbers does not fit, not even with several marbles.
- Every character of a text is five sliders, so long texts make very tall machines.
- Rods only hold the answer. A program cannot read them back, so nothing carries over from one drop to
  the next.
- The simulation assumes rigid parts of exactly the right shape. It knows nothing about warped prints.

Uses [manifold-3d](https://github.com/elalish/manifold) (Apache-2.0) for solids and
[three.js](https://threejs.org) (MIT) for the 3D view. Licenses are in `dist/THIRD-PARTY-LICENSES.txt`.
