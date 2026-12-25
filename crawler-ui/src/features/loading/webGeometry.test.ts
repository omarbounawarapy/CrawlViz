import { describe, expect, it } from "vitest";
import { knots, ringPaths, spokeEnds, WEB_CENTRE, WEB_SIZE } from "./webGeometry";

describe("the web", () => {
  it("starts its spokes straight up and keeps them inside the drawing", () => {
    expect(spokeEnds).toHaveLength(12);
    expect(spokeEnds[0]?.x).toBeCloseTo(WEB_CENTRE);
    expect(spokeEnds[0]?.y).toBeCloseTo(20);
    for (const { x, y } of spokeEnds) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x, y)).toBeLessThanOrEqual(WEB_SIZE);
    }
  });

  it("closes each ring where it began, with one thread between two spokes", () => {
    expect(ringPaths).toHaveLength(7);
    for (const path of ringPaths) {
      const threads = path.split(" Q");
      expect(threads).toHaveLength(13);
      expect(threads.at(-1)?.split(" ").slice(2).join(" ")).toBe(threads[0]?.slice(1));
    }
  });

  it("ties knots on every other ring", () => {
    expect(knots.map(({ ring }) => ring)).toEqual([2, 2, 2, 2, 4, 4, 4, 4, 6, 6, 6, 6]);
  });
});
