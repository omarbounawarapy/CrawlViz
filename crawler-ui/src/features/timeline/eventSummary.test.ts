import { describe, expect, it } from "vitest";

import type { LoggedEvent } from "../crawl-session";
import { eventSummary, pageNames } from "./eventSummary";

const event = (fields: object) => ({ ts: 0, _receivedAt: 0, ...fields }) as LoggedEvent;
const said = (fields: object, log: LoggedEvent[] = []) => eventSummary(event(fields), pageNames(log));

const added = event({
  type: "NODE_ADDED",
  node: { node_id: "1195", url: "https://ar.wikipedia.org/wiki/%D9%83%D8%A8%D8%AF" },
});

describe("eventSummary", () => {
  it("names the page an event is about, in letters", () => {
    expect(eventSummary(added, new Map())).toBe("كبد");
    expect(said({ type: "NODE_STATE_CHANGED", node_id: "1195", state: "CREATED" }, [added])).toBe("كبد is now found");
    expect(said({ type: "NODE_EXPANDED", parent_id: "1195", children_count: 1200 }, [added])).toBe(
      "كبد opened 1,200 links",
    );
  });

  it("takes names from a snapshot too, and falls back to the number", () => {
    const snapshot = event({ type: "SNAPSHOT_FULL", nodes: [{ node_id: "1", url: "https://x.org/a_b" }] });
    const change = { type: "NODE_STATE_CHANGED", node_id: "1", state: "FETCHED" };
    expect(said(change, [snapshot])).toBe("a b is now fetched");
    expect(said(change)).toBe("page 1 is now fetched");
    expect(eventSummary(snapshot, new Map())).toBe("1 page");
  });

  it("shows a priority on the scale of the graph", () => {
    expect(said({ type: "NODE_SCORED_DETAIL", node_id: "1195", priority: 0.35 }, [added])).toBe("كبد, priority 35");
  });

  it("names each setting with its value before and after", () => {
    const changes = [
      { path: "fetch.min_delay", old: 1, new: 3, unit: "s" },
      { path: "pipelines.score.workers", old: 2, new: 4, unit: "" },
    ];
    expect(said({ type: "SETTINGS_CHANGED", changes })).toBe("Fetch min delay 1 s → 3 s, Score workers 2 → 4");
  });

  it("says why a crawl stopped, and nothing when an old recording has no reason", () => {
    expect(said({ type: "CRAWL_STOPPED", reason: "MAX_NODES_REACHED" })).toBe("page limit reached");
    expect(said({ type: "CRAWL_STOPPED" })).toBe("");
    expect(said({ type: "__CRAWL_ENDED", crawl_state: "failed" })).toBe("the crawl failed");
  });

  it("says nothing for a type it does not know", () => {
    expect(said({ type: "FROM_THE_FUTURE" })).toBe("");
  });
});
