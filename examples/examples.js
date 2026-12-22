export const EXAMPLES = [
  { id: 'adder', title: 'Adder', source: `# The marble lands on the sum.
machine adder
input a: 2
input b: 2
output a + b
` },
  { id: 'majority', title: 'Majority vote', source: `# Three people vote. Does the motion pass?
machine vote
input ann, bob, cy
output if ann + bob + cy >= 2 then "PASS" else "FAIL"
` },
  { id: 'parity', title: 'Parity check', source: `# Is an odd number of switches on?
machine parity
input a, b, c, d
output if a ^ b ^ c ^ d then "ODD" else "EVEN"
` },
  { id: 'fulladder', title: 'Full adder', source: `# The building block of every CPU's arithmetic unit.
machine fulladder
input a, b, cin
let half = a ^ b
output c = a & b | half & cin, s = half ^ cin
` },
  { id: 'compare', title: 'Compare two numbers', source: `machine compare
input a: 2
input b: 2
output if a > b then "A" else if a < b then "B" else "TIE"
` },
  { id: 'multiply', title: 'Multiplier', source: `# Multiplication shares less than addition, so it needs a wider board.
machine multiply
input a: 2
input b: 2
output a * b
` },
  { id: 'lunch', title: 'What to eat', source: `# Any decision can be a machine.
machine lunch
input broke, tired, cold
output if broke then (if tired then "TOAST" else "RICE")
       else if cold then "RAMEN"
       else if tired then "PIZZA" else "TACOS"
` },
];
