import { describe, expect, it } from "vitest";
import { CHART_LEFT, CHART_RIGHT, niceMax, PANEL_HEIGHT, PANEL_TOP, roundUp, xOf, yOf } from "./chartScale";

describe("where the axes end", () => {
  it.each([
    [0.9, 1],
    [1.3, 2],
    [3.4, 5],
    [7, 10],
    [42, 50],
  ])("a rate of %d ends its axis at %d", (value, end) => {
    expect(niceMax(value)).toBeCloseTo(end);
  });

  it("a wait's axis ends at the next half power of ten", () => {
    expect(roundUp(20.2)).toBe(25);
    expect(roundUp(20)).toBe(20);
  });
});

describe("where a value is drawn", () => {
  it("fills the panel from its left and bottom to its right and top", () => {
    expect([xOf(0, 8), xOf(8, 8)]).toEqual([CHART_LEFT, CHART_RIGHT]);
    expect([yOf(0, 5), yOf(5, 5)]).toEqual([PANEL_TOP + PANEL_HEIGHT, PANEL_TOP]);
  });
});
