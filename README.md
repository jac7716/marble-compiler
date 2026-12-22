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

That compiles to a two-layer machine, 12 columns wide, with 16 sliders. Others in
[`examples`](examples) find the shortest route between towns, check a password
against its hash, search text, and run a tiny computer whose program is set with
the sliders.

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
| Optimize | `src/diagram.js` | Searches for the smallest machine, and picks the mechanism and directions of each switch |
| Lay out | `src/layout.js` | Places switches with dynamic programming, routes tracks |
| Shape | `src/geometry.js` | Builds the boards, sliders, rods and window as solids |
| Simulate | `src/sim.js` | Rolls a marble over the triangles of those solids, in 3D |
| Show | `app/view.js` | Draws the same triangles with three.js |
| Export | `src/export.js` | Writes STL, ZIP and assembly notes |

**One marble, not one per wire.** Marble logic gates have to make marbles meet at
the right moment. This machine avoids timing completely: each input bit is a
slider, and the marble's path *is* the computation. The bin it reaches is the
answer.

**Switches go four ways.** The machine has two layers of tracks, front and back.
One kind of switch sends the marble forward or backward, the other sends it left
or right. Put together, they read two bits and give the marble four ways out. Most
stations read just one bit.

**Two mechanisms, whichever is smaller.** Forward and backward can be done by a
slider full of 45° chutes, or by a rod with flaps that makes a quarter turn. A flap
takes half the width of a pair of chutes, but all flaps on a rod turn the same way,
so a rod can not treat every path differently. The compiler searches with and
without rods, and only uses them if the machine gets at least 10% smaller.

**Only two layers.** More were tried: 3, 4 and 6, with switches that reach the
next layer or any layer. Every program that fits two layers came out bigger, because
depth grew faster than width shrank. For the checksum example, 13 litres became 26
with three layers and 36 with four.

**One slider sets a bit everywhere.** All the chutes, flaps or wedges for a bit
belong to the same part, so it can switch many tracks and still be one part.

**No truth table.** A 16-bit input has 65,536 cases. Instead of trying each one,
the compiler runs the program once on *functions* of the input bits. Loops are
unrolled, both sides of each `if` are followed, and equal functions are stored
once. Two paths can share a track exactly when their remaining functions match.

**Layers can cross.** On a flat board only neighbouring paths can merge. Here the
front and back tracks pass over each other freely, so each layer can have its own
order. The next row of switches is the shortest sequence that contains both.

**Less plastic.** Boards are hollow except for a thin rib beside each track.
Compared with the smaller of the two older designs (left/right switches only, flat
or with ramps), for a 16 mm marble:

| Program | Space | Plastic, if solid |
| --- | --- | --- |
| 2-bit adder | 1.6 → 1.3 L | 1,239 → 471 cm³ |
| 6-bit Nim | 2.5 → 1.1 L | 1,891 → 447 cm³ |
| Greatest common divisor, 3 bits each | 12.0 → 7.0 L | 9,701 → 1,963 cm³ |
| Divisible by 7, 16 bits | 82 → 20 L | 69,231 → 5,338 cm³ |
| Days in a month | 1.6 → 1.9 L | 1,204 → 635 cm³ |

Space is the closed machine, without the slider ends. It is not always smaller:
a few programs that were already compact stay about the same or grow a little.

**Gaps are rules, not guesses.** Early versions jammed in simulation. The causes
became formulas in `dimensions()`: for example, the space inside a chute is
measured square to its slope and includes slider and marble error.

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

- Up to 24 input bits and 64 columns. Programs whose answer depends on everything at
  once, like multiplying two 4-bit numbers, do not fit.
- Big programs make big machines. The 16-bit example is 1.6 m tall, and most of the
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
