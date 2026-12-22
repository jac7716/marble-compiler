# Marble Compiler

Write a small logic program. Get a 3D-printable machine that computes the answer
with one falling marble.

```
machine adder
input a: 2        # a two-bit number, 0..3
input b: 2
output a + b      # the marble lands on the sum
```

**[Try it in your browser](https://jac7716.github.io/marble-compiler/)**: write programs,
watch them run, test every input, and export the STL files. To use it offline,
download [`dist/marble-compiler.html`](dist/marble-compiler.html) and open it.

> **Status:** checked in simulation only. No machine has been printed yet, so
> real tolerances are unproven.

## How it works

| Stage | File | What it does |
| --- | --- | --- |
| Parse | `src/lang.js` | Lexer, recursive-descent parser, evaluator; produces a truth table |
| Optimize | `src/diagram.js` | Turns the table into a planar decision diagram and searches for a narrow one |
| Lay out | `src/layout.js` | Places switches with isotonic regression and routes tracks that never cross |
| Shape | `src/geometry.js` | Builds the board, sliders and covers as solids |
| Simulate | `src/sim.js` | Rolls a marble through the same outlines, with bounce, friction and spin |
| Export | `src/export.js` | Writes STL, ZIP and assembly notes |

**One marble, not one per wire.** Marble logic gates have to make marbles meet at
the right moment. This machine avoids timing completely: each input bit is a
slider, and the marble's path *is* the computation. At each level it goes left or
right depending on one bit, and the bin it reaches is the answer.

**One slider sets a bit everywhere.** All the wedges on a level belong to the
same bar, so a level may contain any number of switches and still be one part.

**Why the search matters.** Paths that need the same answer can share a track,
but tracks on a flat board cannot cross, so only *neighbouring* paths can merge.
The order in which bits are tested decides what ends up side by side:

| Program | Lanes as written | Lanes after search |
| --- | --- | --- |
| 2-bit adder | 16 | 7 |
| 3-bit adder | 64 | 15 |
| 4-bit adder | 256 | 31 |

An adder ends up needing exactly one lane per possible sum.

**Gaps are rules, not guesses.** Early versions jammed in simulation. The causes
became formulas in `dimensions()`: for example, the space between a wedge and the
far wall is measured square to the slope and includes slider and marble error.

## Commands

Needs Node 20 or newer.

```
npm install
npm test
npm run build
node src/cli.js examples/adder.marble -o out
```

The tests drop marbles for every input of every example under random lean,
bounce, friction, marble size and slider error. They also read the STL bytes back
without the geometry library and check that they are watertight and match the
shape that was simulated.

## Limits

- Up to 10 input bits and 64 lanes.
- Multiplication shares little, so it gets wide fast: 2 bits need 12 lanes, 3 need 56.
- The simulation is 2D. It does not model the marble crossing the thin slots
  around the wedges, a slider drifting, or a warped print.

## Ideas for next steps

- Print one, film it, and compare real results with the simulation.
- Let tracks cross on a second layer, which would shrink the multiplier.
- Memory: a lever the marble flips as it passes, so one drop affects the next.
- Split large boards into tiles that fit a small printer.

Geometry uses [manifold-3d](https://github.com/elalish/manifold) (Apache-2.0).
Its license is in `dist/THIRD-PARTY-LICENSES.txt`.
