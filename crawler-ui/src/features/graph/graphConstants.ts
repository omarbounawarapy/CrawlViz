// How many pages the eye can follow gliding to new places; beyond it they are placed directly.
export const MAX_ANIMATED = 300;
// A link needs this many screen pixels to carry a readable arrowhead.
export const ARROW_MIN_PX = 40;
// The lowest rating that earns a printed score (the plate prints the ones that matter).
export const SCORE_MIN = 0.5;
// An LLM score is out of this many points.
export const SCORE_POINTS = 100;
// Folded "+N pages" nodes rank just above unremarkable pages, so they usually get a label.
export const AGGREGATE_IMPORTANCE = 0.3;
// Zoom limits and the step a button or key takes (each press is one multiplicative step).
export const ZOOM_MIN = 0.02;
export const ZOOM_MAX = 4;
export const ZOOM_STEP = 1.4;
// How often the plate is drawn anew while pages keep coming: a big one takes longer to draw.
export const REDRAW_MS = { small: 100, big: 400 };
