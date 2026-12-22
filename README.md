# Marble Compiler

Write a program. Get a 3D-printable machine that computes the answer with one
falling marble.

```
machine div7
input n: 16                     # any number up to 65,535
var r = 0
for i in 15 downto 0 {          # long division, one bit at a time
  r = (r * 2 + n[i]) % 7
}
output if r == 0 then "YES" else "NO"
```

That compiles to three stacked boards, 7 lanes wide, with 16 sliders.

**[Try it in your browser](https://jac7716.github.io/marble-compiler/)**: write programs,
turn the machine around, pull it apart, watch it run, and export the STL files.
To use it offline, download [`dist/marble-compiler.html`](dist/marble-compiler.html)
and open it.

> **Status:** checked in simulation only. No machine has been printed yet, so
> real tolerances are unproven.

## How it works

| Stage | File | What it does |
| --- | --- | --- |
| Parse | `src/lang.js` | Lexer and recursive-descent parser |
| Analyze | `src/symbolic.js` | Runs the program on all inputs at once, using decision diagrams |
| Optimize | `src/diagram.js` | Searches for a narrow machine, and picks which tracks cross |
| Lay out | `src/layout.js` | Places switches with isotonic regression, routes tracks and ramps |
| Shape | `src/geometry.js` | Builds the boards, sliders and covers as solids |
| Simulate | `src/sim.js` | Rolls a marble over the triangles of those solids, in 3D |
| Show | `app/view.js` | Draws the same triangles with three.js |
| Export | `src/export.js` | Writes STL, ZIP and assembly notes |

**One marble, not one per wire.** Marble logic gates have to make marbles meet at
the right moment. This machine avoids timing completely: each input bit is a
slider, and the marble's path *is* the computation. At each level it goes left or
right depending on one bit, and the bin it reaches is the answer.

**One slider sets a bit everywhere.** All the wedges on a level belong to the
same bar, so a level may contain any number of switches and still be one part.

**No truth table.** A 16-bit input has 65,536 cases. Instead of trying each one,
the compiler runs the program once on *functions* of the input bits. Loops are
unrolled, both sides of each `if` are followed, and equal functions are stored
once. Two paths can share a track exactly when their remaining functions match.

**Tracks can cross.** On a flat board only neighbouring paths can merge. When
tracks need to cross, a 45° ramp takes the marble through to a board behind, and
another brings it forward again. The fewest boards needed is the longest set of
tracks that all cross each other.

| Program | Lanes on one flat board | Lanes with crossings | Boards |
| --- | --- | --- | --- |
| 6-bit Nim | 8 | 3 | 2 |
| Greatest common divisor, 3 bits each | 24 | 13 | 3 |
| Tic-tac-toe winner, 9 squares | 27 | 12 | 3 |
| Divisible by 7, 16 bits | over 64 | 7 | 3 |

Crossings make a machine narrower but taller, because ramps need room. By default
the compiler builds whichever version takes up less space.

**Gaps are rules, not guesses.** Early versions jammed in simulation. The causes
became formulas in `dimensions()`: for example, the space between a wedge and the
far wall is measured square to the slope and includes slider and marble error.

## Language

```
input a: 4, b: 4            # numbers of 1 or more bits, 24 bits in all
let days = [31, 28, 31]     # a value, or a list
var x = a                   # can change: = += -=
fn double(n) = n * 2        # or { ... return n }, no recursion
for i in 0 to 7 { }         # or 7 downto 0
if x > b { } else { }
output if x == 0 then "NONE" else x     # comes last, picks the bin
```

Operators: `+ - * / %`, `& | ^ << >>`, `== != < <= > >=`, `and or not`,
`min max abs`. `n[i]` reads one bit of a number. More in [`examples`](examples).

Loops must have a fixed length, because the machine is finite: every step of the
program is already carved into the boards.

## Commands

Needs Node 20 or newer.

```
npm install
npm test
npm run build
node src/cli.js examples/adder.marble -o out
```

The tests check every input of every example against separate plain JavaScript.
They then drop marbles under random lean, bounce, friction, marble size and slider
error: on every input of small programs, and on enough inputs to use every track
of large ones. They also read the STL bytes back without the geometry library and
check that they are watertight and match the design.

## Limits

- Up to 24 input bits and 64 lanes. Programs whose answer depends on everything at
  once, like multiplying two 4-bit numbers, do not fit.
- Big programs make big machines. The 16-bit example is 3.8 m tall: fine to
  simulate, not practical to print.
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
