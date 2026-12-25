import { expect, it } from "vitest";
import { crawlStateOf } from "./crawlState";

it("draws a frozen graph as a tree of scored pages, its labels on the ring's scale", () => {
  const { nodes, edges } = crawlStateOf({
    topic: "t",
    total: 2,
    shown: 2,
    cross_links: 0,
    nodes: [
      { id: "s", parent: null, title: "Seed", label: 2, depth: 0 },
      { id: "c", parent: "s", title: "Child", label: 1, depth: 1 },
    ],
  });
  expect([...edges]).toEqual(["s→c"]);
  expect([...nodes.values()].map(({ llm_score }) => llm_score)).toEqual([100, 50]);
});
