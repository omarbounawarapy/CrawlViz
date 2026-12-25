import { expect, it, vi } from "vitest";
import { drawEdges } from "./drawEdges";
import type { DrawnPage } from "./graphTypes";

const page = (id: string, x?: number, y?: number): DrawnPage => ({ id, node_id: id, x, y });
const link = (source: DrawnPage, target: DrawnPage) => ({ id: `${source.id}→${target.id}`, source, target });

/** Draws on a 400 by 300 canvas and says how strongly each curve and arrow was drawn. */
function draw(links: ReturnType<typeof link>[], dimmed: string[] = []) {
  const canvas = document.createElement("canvas");
  Object.defineProperties(canvas, { clientWidth: { value: 400 }, clientHeight: { value: 300 } });
  const drawn = { curves: [] as number[], arrows: 0 };
  const ctx = {
    globalAlpha: 1,
    ...{ setTransform: vi.fn(), clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn() },
    ...{ stroke: vi.fn(), fill: vi.fn() },
    bezierCurveTo: () => drawn.curves.push(ctx.globalAlpha),
    closePath: () => (drawn.arrows += 1),
  };
  vi.spyOn(canvas, "getContext").mockReturnValue(ctx as unknown as null);
  drawEdges(canvas, {
    links,
    transform: { x: 0, y: 0, k: 1 },
    dim: (id) => (dimmed.includes(id) ? 0.2 : 1),
    center: { x: 0, y: 0, aspect: 1 },
  });
  return drawn;
}

const near = page("near", 50, 50);
const far = page("far", 350, 250);

it("draws a link in view with its arrow", () => {
  expect(draw([link(near, far)])).toEqual({ curves: [1], arrows: 1 });
});

it("leaves out links beyond the window and to pages without a place yet", () => {
  expect(draw([link(page("a", 900, 50), page("b", 990, 50)), link(near, page("new"))]).curves).toEqual([]);
});

it("fades a link with one end outside the selection, without an arrow", () => {
  const { curves, arrows } = draw([link(near, far)], ["far"]);
  expect(curves).toHaveLength(1);
  expect(curves[0]).toBeLessThan(0.5);
  expect(arrows).toBe(0);
});

it("gives a link too short to read no arrow", () => {
  expect(draw([link(near, page("next", 54, 50))])).toEqual({ curves: [1], arrows: 0 });
});
