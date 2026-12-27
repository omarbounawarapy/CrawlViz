import { describe, expect, it } from "vitest";
import defaults from "./fixtures/defaults.json";
import { STAGE_NAMES, stageName } from "./pipelineNames";

describe("stage names", () => {
  it("gives the diagram and the table one name per stage", () => {
    expect(STAGE_NAMES.fetch).toBe("Fetch");
    expect(stageName("prioritize")).toBe("Order queue");
    expect(stageName("unknown_stage")).toBe("unknown stage");
  });

  it("names every pipeline the backend defaults carry", () => {
    for (const key of Object.keys(defaults.pipelines)) expect(STAGE_NAMES).toHaveProperty(key);
    expect(stageName("debug_log")).toBe("Debug trace");
  });
});
