import { describe, it, expect } from "vitest";
import { deriveMetrics } from "./metrics";
import type { NodeState } from "../../../../../docs/crawl_messages";
import { sketch } from "../../../test/sketch";
import { INITIAL_STATE, type CrawlPage, type CrawlState } from "./crawlState";

function stateWithNodes(states: NodeState[]): CrawlState {
  const pages = states.map((state, index) => sketch<CrawlPage>({ node_id: String(index), state }));
  return { ...INITIAL_STATE, nodes: new Map(pages.map((page) => [page.node_id, page])) };
}

describe("deriveMetrics", () => {
  it("counts fetched pages as the nodes that have left CREATED, and found as all of them", () => {
    const metrics = deriveMetrics(stateWithNodes(["CREATED", "CREATED", "FETCHED", "SCORED", "EXPANDED"]));
    expect(metrics.nodes_created).toBe(5);
    expect(metrics.nodes_fetched).toBe(3);
  });

  it("reports no fetched pages for an empty or all-CREATED crawl", () => {
    expect(deriveMetrics(INITIAL_STATE).nodes_fetched).toBe(0);
    expect(deriveMetrics(stateWithNodes(["CREATED"])).nodes_fetched).toBe(0);
  });
});
