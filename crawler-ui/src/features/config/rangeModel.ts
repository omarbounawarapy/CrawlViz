/** Arithmetic of the sliders and steppers. */

const PRECISION = 1e6;

/** Drops the noise of adding decimal steps: 0.30000000000000004 is 0.3. */
export const roundStep = (value: number): number => Math.round(value * PRECISION) / PRECISION;

export const clampRange = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export interface Pair {
  low: number;
  high: number;
}

export interface Scale {
  min: number;
  max: number;
  step: number;
}

/** Move one thumb of a pair to `value`; the thumbs can never cross or leave the scale. */
export function clampPair({ low, high }: Pair, which: keyof Pair, value: number, { min, max, step }: Scale): Pair {
  const snapped = roundStep(Math.round((value - min) / step) * step + min);
  return which === "low"
    ? { low: Math.max(min, Math.min(snapped, roundStep(high - step))), high }
    : { low, high: Math.min(max, Math.max(snapped, roundStep(low + step))) };
}
