import { describe, it, expect } from "vitest";
import { eventSummary, hasScore, stopReasonWords } from "./formatters";

describe("hasScore", () => {
  it("counts a score of 0 as a score", () => {
    expect(hasScore(0)).toBe(true);
    expect(hasScore(72)).toBe(true);
    expect(hasScore(0.5)).toBe(true);
  });

  it("rejects a missing score", () => {
    expect(hasScore(null)).toBe(false);
    expect(hasScore(undefined)).toBe(false);
    expect(hasScore("")).toBe(false);
    expect(hasScore(Number.NaN)).toBe(false);
  });
});

describe("why a crawl ended", () => {
  it("says it in words", () => {
    expect(stopReasonWords("FRONTIER_EXHAUSTED")).toBe("no more links to follow");
    expect(eventSummary({ type: "CRAWL_STOPPED", reason: "MAX_NODES_REACHED" })).toBe("page limit reached");
  });

  it("still reads as words for a reason it does not know", () => {
    expect(stopReasonWords("SOME_NEW_REASON")).toBe("some new reason");
  });

  it("adds nothing when an old recording has no reason", () => {
    expect(eventSummary({ type: "CRAWL_STOPPED" })).toBe("");
  });
});
