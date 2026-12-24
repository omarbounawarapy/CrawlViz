import { describe, expect, it } from "vitest";
import { recordSlices } from "./recordSlices";

describe("recordSlices", () => {
  it("covers the whole record without a gap or an overlap", () => {
    const slices = recordSlices(new Array<string>(103).fill("NODE_ADDED"), 103, 10);
    expect(slices).toHaveLength(10);
    expect([slices[0]?.from, slices.at(-1)?.to]).toEqual([0, 102]);
    slices.slice(1).forEach((slice, i) => {
      expect(slice.from).toBe((slices[i]?.to ?? 0) + 1);
    });
  });

  it("stands as tall as the activity in it, ticks of the stages left out", () => {
    const types = ["NODE_ADDED", "NODE_ADDED", "PIPELINE_EVENT", "NODE_ADDED", "PIPELINE_EVENT", "PIPELINE_EVENT"];
    const [busy, half, quiet] = recordSlices(types, 6, 3).map((slice) => slice.height);
    expect([busy, half, quiet]).toEqual([1, 0.61, 0.22]);
  });

  it("marks an error and a stop, at full height", () => {
    const types = ["NODE_ADDED", "NODE_ADDED", "NODE_ERROR", "PIPELINE_EVENT", "CRAWL_STOPPED", "PIPELINE_EVENT"];
    const [plain, error, stop] = recordSlices(types, 6, 3);
    expect(plain).toMatchObject({ error: false, stop: false });
    expect(error).toMatchObject({ error: true, stop: false, height: 1 });
    expect(stop).toMatchObject({ error: false, stop: true, height: 1 });
  });

  it("is one flat slice for an empty record", () => {
    expect(recordSlices([], 0, 40)).toEqual([{ from: 0, to: -1, error: false, stop: false, height: 0.22 }]);
  });
});
