import { activeColors } from "../../shared/theme";
import type { PlateTransform } from "./annotations";
import { ARROW_MIN_PX } from "./graphConstants";
import { isPlaced, type PageLayout, type PlateCentre, type PlateLink, type Point } from "./graphTypes";
import { edgeCurve } from "./layout";

/** How much a link outside the selected neighbourhood fades. */
const FADED = 0.12;
/** The arrow stands this far before the end of its link, clear of the page's ring. */
const ARROW_GAP = 14;
const ARROW_LENGTH = 7;
/** Arrows stop growing at this zoom. */
const ARROW_MAX_ZOOM = 1.2;

/** A link's curve on screen: its start, the two points that bend it, and its end. */
type ScreenCurve = [start: Point, bend: Point, lastBend: Point, end: Point];

export interface EdgeDrawing extends Pick<PageLayout, "links" | "center"> {
  transform: PlateTransform;
  /** 1 for a page the selection touches. */
  dim: (id: string) => number;
}

function curveOnScreen({ source, target }: PlateLink, centre: PlateCentre, zoom: PlateTransform): ScreenCurve | null {
  if (!isPlaced(source) || !isPlaced(target)) return null;
  const [x0, y0, x1, y1, x2, y2, x3, y3] = edgeCurve(source, target, centre.x, centre.y, centre.aspect);
  const at = (x: number, y: number): Point => ({ x: x * zoom.k + zoom.x, y: y * zoom.k + zoom.y });
  return [at(x0, y0), at(x1, y1), at(x2, y2), at(x3, y3)];
}

/** A curve stays inside its four points, so with all of them past one side it cannot be seen. */
const isOutside = (curve: ScreenCurve, width: number, height: number) =>
  curve.every(({ x }) => x < 0) ||
  curve.every(({ x }) => x > width) ||
  curve.every(({ y }) => y < 0) ||
  curve.every(({ y }) => y > height);

function drawCurves(ctx: CanvasRenderingContext2D, curves: ScreenCurve[]): void {
  ctx.beginPath();
  for (const [start, bend, lastBend, end] of curves) {
    ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(bend.x, bend.y, lastBend.x, lastBend.y, end.x, end.y);
  }
  ctx.stroke();
}

function drawArrowheads(ctx: CanvasRenderingContext2D, curves: ScreenCurve[], zoom: number): void {
  const size = ARROW_LENGTH * Math.min(zoom, ARROW_MAX_ZOOM);
  ctx.beginPath();
  for (const [start, , lastBend, end] of curves) {
    // An arrowhead needs room to be read.
    if (Math.hypot(end.x - start.x, end.y - start.y) < ARROW_MIN_PX) continue;
    const dx = end.x - lastBend.x;
    const dy = end.y - lastBend.y;
    const length = Math.hypot(dx, dy) || 1;
    const along = { x: dx / length, y: dy / length };
    const tip = { x: end.x - along.x * ARROW_GAP * zoom, y: end.y - along.y * ARROW_GAP * zoom };
    const back = { x: tip.x - along.x * size, y: tip.y - along.y * size };
    const half = size / 2;
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(back.x + along.y * half, back.y - along.x * half);
    ctx.lineTo(back.x - along.y * half, back.y + along.x * half);
    ctx.closePath();
  }
  ctx.fill();
}

/** Matches the canvas to its box and the screen's pixels, and empties it. */
function clear(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void {
  const ratio = window.devicePixelRatio || 1;
  const { clientWidth, clientHeight } = canvas;
  const width = Math.round(clientWidth * ratio);
  const height = Math.round(clientHeight * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, clientWidth, clientHeight);
}

/**
 * Draws the links on the canvas under the SVG. A rule is a hairline: one screen pixel at every
 * zoom. Links in view are drawn at full strength so each one keeps 3:1 against the paper
 * (WCAG 1.4.11); only links outside the selected neighbourhood (`dim`) fade back.
 */
export function drawEdges(canvas: HTMLCanvasElement, { links, transform, dim, center }: EdgeDrawing): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  clear(canvas, ctx);
  const { edge, stageScored } = activeColors();
  ctx.strokeStyle = edge;
  ctx.fillStyle = stageScored;
  ctx.lineWidth = 1;

  const strong: ScreenCurve[] = [];
  const faded: ScreenCurve[] = [];
  for (const link of links) {
    const curve = curveOnScreen(link, center, transform);
    if (!curve || isOutside(curve, canvas.clientWidth, canvas.clientHeight)) continue;
    const isStrong = dim(link.source.id) === 1 && dim(link.target.id) === 1;
    (isStrong ? strong : faded).push(curve);
  }
  drawCurves(ctx, strong);
  drawArrowheads(ctx, strong, transform.k);
  ctx.globalAlpha = FADED;
  drawCurves(ctx, faded);
  ctx.globalAlpha = 1;
}
