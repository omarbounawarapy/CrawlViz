/** Where a value of the request charts is drawn, and where their axes end. */

export const CHART_WIDTH = 640;
/** Room at the left for the axis figures, and at the top for a panel's title. */
export const CHART_LEFT = 52;
export const CHART_RIGHT = CHART_WIDTH - 12;
export const PANEL_TOP = 14;
export const PANEL_HEIGHT = 100;

const SMALLEST = 1e-6;
const NICE_STEPS = [1, 2, 5];

const powerOfTen = (value: number) => 10 ** Math.floor(Math.log10(Math.max(value, SMALLEST)));

/** The next 1, 2 or 5 times a power of ten, so the axis reads cleanly. */
export function niceMax(value: number): number {
  const power = powerOfTen(value);
  const [step = 10] = NICE_STEPS.filter((nice) => value / power <= nice);
  return step * power;
}

/** The next multiple of half a power of ten (20.2 becomes 25), so the axis ends not far above. */
export function roundUp(value: number): number {
  const step = powerOfTen(value) / 2;
  return Math.ceil(value / step) * step;
}

export const xOf = (time: number, end: number): number => CHART_LEFT + (time / end) * (CHART_RIGHT - CHART_LEFT);

export const yOf = (value: number, max: number): number => PANEL_TOP + PANEL_HEIGHT * (1 - value / max);
