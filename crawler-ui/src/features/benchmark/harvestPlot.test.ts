import { describe, expect, it } from "vitest";
import {
  bandPath,
  harvestScales,
  lastSharedK,
  lineEnds,
  linePath,
  measuredPoints,
  PLOT,
  rankingAt,
} from "./harvestPlot";
import type { ArmCurve } from "./replies";

const curve = (means: (number | null)[], ci95: number | null = null): ArmCurve => ({
  runs: 1,
  short: 0,
  rel_per_call: null,
  rel_per_1k_tokens: null,
  points: means.map((mean, index) => ({ k: index + 1, mean, ci95 })),
});

describe("harvest chart geometry", () => {
  it("spans the plot from the first page to the last, and finds the k under a place", () => {
    const { maxK, x, y, kAt } = harvestScales({ bfs: curve([0, 0, 0]), cascade: curve([1, 1, 1, 1, 1]) });
    expect(maxK).toBe(5);
    expect([x(1), x(5)]).toEqual([PLOT.left, PLOT.right]);
    expect([y(0), y(1)]).toEqual([PLOT.bottom, PLOT.top]);
    expect(kAt(x(3) + 1)).toBe(3);
    expect([kAt(0), kAt(PLOT.width)]).toEqual([1, 5]);
  });

  it("keeps the end labels of close curves apart, in the order of their curves", () => {
    const series = { bfs: curve([0.5]), cascade: curve([0.51]), random: curve([0.5]) };
    const ends = lineEnds(series, harvestScales(series));
    expect(ends[0]?.arm).toBe("cascade");
    const gaps = ends.slice(1).map(({ y }, index) => y - (ends[index]?.y ?? y));
    expect(gaps).toEqual([13, 13]);
  });

  it("draws nothing for a curve without a mean, and keeps a band inside the plot", () => {
    const scales = harvestScales({ cascade: curve([1, 1]) });
    expect(linePath(measuredPoints(curve([null, null])), scales)).toBe("");
    expect(bandPath(measuredPoints(curve([1, 1])), scales)).toBe("");
    expect(bandPath(measuredPoints(curve([1, 1], 0.5)), scales)).toBe("M44,12L435,12L435,135L44,135Z");
  });

  it("ranks the arms where all of them can be compared", () => {
    const series = { bfs: curve([0.2, 0.9]), cascade: curve([0.6, 0.7, 0.8]), broken: curve([null]) };
    expect(lastSharedK(series)).toBe(2);
    expect(rankingAt(series, 2)).toEqual([
      { arm: "bfs", mean: 0.9 },
      { arm: "cascade", mean: 0.7 },
    ]);
  });
});
