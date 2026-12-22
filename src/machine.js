// The moving parts, shared by the simulator and the printable model.

/** Which way a bar must be pushed for a bit value: -1 is in (left), +1 is out. */
export function sliderPosition(row, bit) {
  const marbleGoesRight = Boolean(bit) !== row.flipped;
  return marbleGoesRight ? -1 : 1;
}

/** The wedge at slider position -1 (in), 0 or +1 (out). */
export function wedgePolygon(row, x, position, dim, nudge = 0) {
  const { half, top, bottom } = dim.wedge, cx = x + position * dim.shift + nudge;
  return [[cx - 0.5, row.forkY + top], [cx + 0.5, row.forkY + top], [cx + half, row.forkY + bottom], [cx - half, row.forkY + bottom]];
}

/** Slider dimensions along its length, measured in the middle position. */
export const FIT = 0.35; // clearance around moving parts
export const KNOB = 22;
export const sliderSpan = ({ width, dim }) => ({ start: 10 + FIT + dim.shift, end: width - 10 - FIT - dim.shift, neckEnd: width + dim.shift + 1 });
export const sliderLength = (plan) => sliderSpan(plan).neckEnd + KNOB - sliderSpan(plan).start;
