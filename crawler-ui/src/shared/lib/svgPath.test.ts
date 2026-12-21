import { describe, expect, it } from "vitest";
import { svgNumber } from "./svgPath";

describe("svgNumber", () => {
  it("rounds to one decimal with a plain point and no grouping, whatever the locale", () => {
    expect(svgNumber(1234.56)).toBe("1234.6");
    expect(svgNumber(12)).toBe("12");
    expect(svgNumber(-0.04)).toBe("0");
  });
});
