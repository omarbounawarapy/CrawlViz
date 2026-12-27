import { describe, expect, it } from "vitest";
import type { CandidateRecord } from "../../../../docs/crawl_messages";
import type { GraphPage } from "./graphTypes";
import { countLinks, countMatches, highestPriority, linksToMark, neighbourhoodOf } from "./viewFacts";

const page = (id: string, parent: string | null, more: Partial<GraphPage> = {}): [string, GraphPage] => [
  id,
  { node_id: id, parent_id: parent, url: `https://site.org/${id}`, ...more },
];

const NODES = new Map([
  page("seed", null, { priority: 0.2 }),
  page("Star", "seed", { priority: 0.9 }),
  page("dust", "seed", { priority: null }),
  page("dwarf", "Star"),
  page("nova", "dwarf"),
]);

const link = (parent: string, name: string, decision: "dropped" | "trusted") =>
  ({ parent_id: parent, url: `https://site.org/${name}`, decision }) as CandidateRecord;

describe("facts about the drawn crawl", () => {
  it("measures priorities against the highest one", () => {
    expect(highestPriority(NODES)).toBe(0.9);
    expect(highestPriority(new Map())).toBe(0);
  });

  it("keeps the selected page with its path to the seed page and its children", () => {
    expect([...(neighbourhoodOf("Star", NODES) ?? [])].sort()).toEqual(["Star", "dwarf", "seed"]);
    expect(neighbourhoodOf(null, NODES)).toBeNull();
  });

  it("ends when pages name each other as parent", () => {
    const loop = new Map([page("a", "b"), page("b", "a")]);
    expect([...(neighbourhoodOf("a", loop) ?? [])].sort()).toEqual(["a", "b"]);
  });

  it("counts matches whatever their case, and none without a search", () => {
    expect(countMatches(NODES, "star")).toBe(1);
    expect(countMatches(NODES, "")).toBe(0);
  });

  it("counts skipped and trusted links by page", () => {
    const counts = countLinks([
      link("seed", "x", "dropped"),
      link("seed", "y", "trusted"),
      link("seed", "z", "dropped"),
    ]);
    expect(counts.get("seed")).toEqual({ dropped: 2, trusted: 1 });
  });

  it("marks a link only while it is no page itself and its page is drawn", () => {
    const links = [link("seed", "x", "dropped"), link("seed", "Star", "trusted"), link("gone", "y", "dropped")];
    expect(linksToMark(links, NODES, () => true)).toEqual([links[0]]);
    expect(linksToMark(links, NODES, () => false)).toEqual([]);
  });
});
