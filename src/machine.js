// The moving parts, shared by the simulator, the view and the printable model.

export const KNOB = 20;
/** How far in front of the front layer's floor a knob ends, and how much further a handle does. */
export const KNOB_FRONT = 8, HANDLE = 2.5;

/** Sliders that are pulled out for 0 and pushed in by one cell for 1. */
export const pulls = (slider) => slider.kind === 'depth' || slider.kind === 'fan';

/**
 * How far a slider is moved for a bit value, in mm along x. Depth sliders are
 * pulled out for 0 and pushed in by one cell for 1. Side sliders move either
 * way from the middle; the marble rolls off the side the wedge is not on.
 */
export function sliderOffset(slider, bit, dim) {
  if (pulls(slider)) return bit ? -slider.pitch : 0;
  return (Boolean(bit) !== slider.flip ? -1 : 1) * dim.shift;
}

/**
 * How far a part is moved and turned for a bit value: `x` in mm, `angle` in
 * radians. Rods make a quarter turn. A positive angle tips flaps to the front.
 */
export function pose(part, bit, dim) {
  if (part.kind === 'rod') return { x: 0, angle: bit ? (part.turn ? -1 : 1) * Math.PI / 2 : 0 };
  return { x: sliderOffset(part, bit, dim), angle: 0 };
}

/** The value a slider stands for when it is pushed all the way in. */
export const valueIn = (slider) => (pulls(slider) || !slider.flip ? 1 : 0);

/** Where the knob starts, in the slider's own position. It clears the frame when pushed in. */
export const knobStart = (slider, { width, dim }) => slider.kind === 'rod' ? width + 1 : (pulls(slider) ? slider.to + dim.stop : width + 1 + dim.shift);

export const sliderLength = (slider, plan) => knobStart(slider, plan) + KNOB - slider.from;
