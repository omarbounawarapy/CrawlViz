/** The geometry of the harvest chart: where a k and a share fall, the lines, and their end labels. */
import { svgNumber } from "../../shared/lib";
import type { ArmCurve, ArmCurves, CurvePoint } from "./replies";

export const PLOT = { width: 640, height: 300, left: 44, right: 435, top: 12, bottom: 258 } as const;
/** The least distance between two end labels, so they never overprint. */
const LABEL_STEP = 13;
/** From a line's end to the baseline of its label. */
const LABEL_DROP = 4;

export interface MeasuredPoint {
  k: number;
  mean: number;
  ci95: number | null;
}

export interface HarvestScales {
  maxK: number;
  x: (k: number) => number;
  y: (share: number) => number;
  /** The k nearest to a horizontal place in the plot. */
  kAt: (x: number) => number;
}

export function harvestScales(series: ArmCurves): HarvestScales {
  const maxK = Math.max(1, ...Object.values(series).map(({ points }) => points.length));
  const steps = Math.max(1, maxK - 1);
  const width = PLOT.right - PLOT.left;
  return {
    maxK,
    x: (k) => PLOT.left + ((k - 1) / steps) * width,
    y: (share) => PLOT.bottom - share * (PLOT.bottom - PLOT.top),
    kAt: (x) => Math.min(maxK, Math.max(1, Math.round(1 + ((x - PLOT.left) / width) * steps))),
  };
}

const isMeasured = (point: CurvePoint): point is MeasuredPoint => point.mean != null;

/** The points of a curve that have a mean. */
export const measuredPoints = (curve: ArmCurve | undefined): MeasuredPoint[] => curve?.points.filter(isMeasured) ?? [];

const pathThrough = (places: [x: number, y: number][]) =>
  places.map(([x, y]) => `${svgNumber(x)},${svgNumber(y)}`).join("L");

export const linePath = (points: MeasuredPoint[], { x, y }: HarvestScales): string =>
  points.length === 0 ? "" : `M${pathThrough(points.map(({ k, mean }) => [x(k), y(mean)]))}`;

/** The area between the ends of each point's interval; empty when fewer than two points have one. */
export function bandPath(points: MeasuredPoint[], { x, y }: HarvestScales): string {
  const upper: [number, number][] = [];
  const lower: [number, number][] = [];
  for (const { k, mean, ci95 } of points) {
    if (ci95 == null) continue;
    upper.push([x(k), y(Math.min(1, mean + ci95))]);
    lower.unshift([x(k), y(Math.max(0, mean - ci95))]);
  }
  return upper.length < 2 ? "" : `M${pathThrough([...upper, ...lower])}Z`;
}

export interface LineEnd {
  arm: string;
  x: number;
  /** The baseline of the label, moved down where it would touch the one above. */
  y: number;
}

/** Where each arm's name stands: at the end of its line, clear of the others. */
export function lineEnds(series: ArmCurves, scales: HarvestScales): LineEnd[] {
  const ends: LineEnd[] = [];
  for (const [arm, curve] of Object.entries(series)) {
    const last = measuredPoints(curve).at(-1);
    if (last) ends.push({ arm, x: scales.x(last.k), y: scales.y(last.mean) + LABEL_DROP });
  }
  ends.sort((a, b) => a.y - b.y);
  let free = -Infinity;
  for (const end of ends) {
    end.y = Math.max(end.y, free);
    free = end.y + LABEL_STEP;
  }
  return ends;
}

export interface RankedArm {
  arm: string;
  mean: number;
}

/** The arms that have a mean at `k`, best first. */
export function rankingAt(series: ArmCurves, k: number): RankedArm[] {
  const ranked: RankedArm[] = [];
  for (const [arm, curve] of Object.entries(series)) {
    const mean = curve.points[k - 1]?.mean;
    if (mean != null) ranked.push({ arm, mean });
  }
  return ranked.sort((a, b) => b.mean - a.mean);
}

/** The last k that every arm with results reached: where the arms can be compared. */
export function lastSharedK(series: ArmCurves): number {
  const reached = Object.values(series)
    .map((curve) => measuredPoints(curve).at(-1)?.k)
    .filter((k) => k !== undefined);
  return reached.length === 0 ? 1 : Math.min(...reached);
}
