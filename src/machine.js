// The moving parts, shared by the simulator, the view and the printable model.

export const KNOB = 20;

/**
 * How far a slider is moved for a bit value, in mm along x. Depth sliders are
 * pulled out for 0 and pushed in by one cell for 1. Side sliders move either
 * way from the middle; the marble rolls off the side the wedge is not on.
 */
export function sliderOffset(slider, bit, dim) {
  if (slider.kind === 'depth') return bit ? -slider.pitch : 0;
  return (Boolean(bit) !== slider.flip ? -1 : 1) * dim.shift;
}

/** The value a slider stands for when it is pushed all the way in. */
export const valueIn = (slider) => (slider.kind === 'depth' || !slider.flip ? 1 : 0);

/** Where the knob starts, in the slider's own position. It clears the frame when pushed in. */
export const knobStart = (slider, { width, dim }) => (slider.kind === 'depth' ? slider.to + dim.stop : width + 1 + dim.shift);

export const sliderLength = (slider, plan) => knobStart(slider, plan) + KNOB - slider.from;
