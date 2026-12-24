import { describe, expect, it } from "vitest";
import { crawlReducer, INITIAL_STATE } from "../../features/crawl-session";
import { sampleMessages } from "./sampleEvents";
import { grownSample, SAMPLE_LINKS, SAMPLE_PAGES, wantedPages } from "./sampleTree";

describe("the sample crawl", () => {
  it("is the fixed tree unless the address asks for more pages than it has", () => {
    expect(["", "?demo", "?demo=5", "?demo=many"].map(wantedPages)).toEqual([0, 0, 0, 0]);
    expect(wantedPages("?demo=300")).toBe(300);
    expect(wantedPages("?demo=99999")).toBe(3000);
  });

  it("grows the same tree each time, every page under one that came before it", () => {
    const pages = grownSample(300);
    expect(pages).toHaveLength(300);
    expect(grownSample(300)).toEqual(pages);
    const seen = new Set<string | null>([null]);
    for (const { slug, parent } of pages) {
      expect(seen.has(parent)).toBe(true);
      seen.add(slug);
    }
  });

  it.each([0, 100])("leaves the crawl state with all its pages when played (grown to %i)", (size) => {
    const inOrder = [...sampleMessages(size)].sort((a, b) => a.afterMs - b.afterMs);
    const state = inOrder.map(({ at }) => at(1)).reduce(crawlReducer, INITIAL_STATE);
    const pages = size === 0 ? SAMPLE_PAGES : grownSample(size);
    expect([...state.nodes.values()].map((page) => page.state)).toEqual(pages.map((page) => page.state));
    expect(state.candidates).toHaveLength(size === 0 ? SAMPLE_LINKS.length : 0);
    expect(state.edges.size).toBe(pages.length - 1);
  });
});
