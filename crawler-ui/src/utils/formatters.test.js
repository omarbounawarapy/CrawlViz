import { describe, it, expect } from "vitest";
import { pathOf, eventSummary, hasScore, stateLabel, stateWord, stopReasonWords } from "./formatters";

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

describe("a page's state", () => {
  it("reads the same mid-sentence and as a label", () => {
    expect(stateWord("CREATED")).toBe("found");
    expect(stateLabel("CREATED")).toBe("Found");
  });

  it("shows a state it does not know as it came", () => {
    expect(stateWord("NEW_STATE")).toBeUndefined();
    expect(stateLabel("NEW_STATE")).toBe("NEW_STATE");
  });
});

describe("pathOf", () => {
  it("shows letters, not their percent codes", () => {
    expect(pathOf("https://fr.wikipedia.org/Université_de_Tunis?q=é")).toBe("/Université_de_Tunis?q=é");
  });

  it("leaves a path that does not decode as it is", () => {
    expect(pathOf("https://x.org/100%")).toBe("/100%");
  });
});

describe("a change to the running crawl", () => {
  it("names each setting with its value before and after", () => {
    const changes = [
      { path: "fetch.min_delay", old: 1, new: 3, unit: "s" },
      { path: "pipelines.score.workers", old: 2, new: 4, unit: "" },
    ];
    expect(eventSummary({ type: "SETTINGS_CHANGED", changes })).toBe("Fetch min delay 1 s → 3 s, Score workers 2 → 4");
  });
});
