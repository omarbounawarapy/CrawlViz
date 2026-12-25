import { expect, it } from "vitest";
import { spokenName } from "./spokenName";

const facts = { relevance: null, childCount: 0, ghosts: undefined, missesSearch: false };

it("names the seed page", () => {
  expect(spokenName({ node_id: "a", url: "/wiki/A", depth: 0, state: "EXPANDED" }, facts)).toBe(
    "/wiki/A, seed page, expanded",
  );
});

it("says what the marks around a page say", () => {
  const page = { node_id: "b", parent_id: "a", url: "/wiki/B%20C", depth: 2, state: "SCORED" };
  const name = spokenName(page, {
    relevance: 0.7,
    childCount: 1,
    ghosts: { dropped: 2, trusted: 1 },
    missesSearch: true,
  });
  expect(name).toBe(
    "/wiki/B C, depth 2, scored, relevance 70 of 100, 1 child page, 2 links skipped, " +
      "1 followed without the LLM, does not match the search",
  );
});

it("says what a folded group opens", () => {
  expect(spokenName({ node_id: "agg:a", isAggregate: true, count: 12 }, facts)).toBe("Show 12 more pages");
});
