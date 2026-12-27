import { describe, expect, it } from "vitest";
import { growPlate, placeNote } from "./plateGraph";

const SHAPE = { seed: 12489193, branches: 5, width: 640, height: 520, reach: 130 };

describe("the landing page's graph", () => {
  it("is the same for the same seed and another for the next", () => {
    expect(growPlate(SHAPE)).toEqual(growPlate(SHAPE));
    expect(growPlate(SHAPE).pages).not.toEqual(growPlate({ ...SHAPE, seed: 77 }).pages);
  });

  it("links every page but the seed to one parent, a ring closer in", () => {
    const { pages, links } = growPlate(SHAPE);
    expect(links.map(({ to }) => to)).toEqual(pages.slice(1));
    for (const { from, to } of links) expect(to.depth).toBe(from.depth + 1);
    expect(pages.filter(({ depth }) => depth === 1)).toHaveLength(5);
  });

  it("drops or trusts links on the last ring only", () => {
    const special = growPlate(SHAPE).pages.filter(({ kind }) => kind === "dropped" || kind === "trusted");
    expect(special.length).toBeGreaterThan(0);
    for (const { depth } of special) expect(depth).toBe(3);
  });

  it("notes a promising page, inside the picture and over no other page", () => {
    const graph = growPlate(SHAPE);
    const note = placeNote(graph);
    if (!note) throw new Error("no note");
    expect(note.page.score).toBeGreaterThan(0.5);
    expect(note.x).toBeGreaterThanOrEqual(graph.box.x);
    expect(note.x + note.width).toBeLessThanOrEqual(graph.box.x + graph.box.width);
    expect(note.y).toBeGreaterThanOrEqual(graph.box.y);
    const isUnder = ({ x, y }: { x: number; y: number }) =>
      x > note.x && x < note.x + note.width && y > note.y && y < note.y + note.height;
    expect(graph.pages.filter(isUnder)).toEqual([]);
  });
});
