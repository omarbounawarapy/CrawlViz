/** Writes page names and scores on the plate, as many as there is room for. */
import { formatScore } from "../../shared/lib";
import { SCORE_MIN } from "./graphConstants";
import { isPlaced, type DrawnPage, type PageLayout, type PageMarks, type Point } from "./graphTypes";
import { LabelRoom, type ScreenBox } from "./labelRoom";
import { bezierPoint, edgeCurve, LABEL, labelCapacity } from "./layout";
import { labelText, radiusOf, textWidth } from "./pageText";

/** How far outside the window, in screen pixels, a page or link still counts. */
const MARGIN_PX = 30;
/** Where along a link its points are marked, for names to keep off. */
const LINK_POINTS = [0.2, 0.4, 0.6, 0.8];
/** Pages that compete for the room, for each name there is room for. */
const CANDIDATES_PER_LABEL = 1.6;
/** The relevance ring and some air around a page. */
const RING_PX = 3.5;
const MIN_RADIUS_PX = 2.5;
const LABEL_GAP_PX = 4;
/** From here on a spoke counts as running sideways. */
const SIDEWAYS = 0.35;
/** The leader starts on the ring, up and to the right. */
const DIAGONAL = 0.71;

export interface PlateTransform extends Point {
  k: number;
}

export interface AnnotationInput extends PageLayout {
  transform: PlateTransform;
  /** 1 for a page the selection touches. */
  dim: (id: string) => number;
  selectedId: string | null;
  width: number;
  height: number;
  /** The writing on show; it is brought up to date. */
  shown: Set<SVGElement>;
}

/** A page in the window, in screen pixels. */
interface PageOnScreen {
  page: DrawnPage;
  marks: PageMarks;
  at: Point;
  radius: number;
}

type Anchor = "start" | "middle" | "end";

/** Where writing goes, from the middle of its page. */
interface Spot {
  dx: number;
  dy: number;
  anchor: Anchor;
}

function pagesInView({ nodes, transform: { x, y, k }, width, height }: AnnotationInput): PageOnScreen[] {
  const pages: PageOnScreen[] = [];
  for (const page of nodes.values()) {
    if (!isPlaced(page) || !page.marks) continue;
    const at = { x: page.x * k + x, y: page.y * k + y };
    if (!isInWindow(at, width, height)) continue;
    pages.push({ page, marks: page.marks, at, radius: Math.max(MIN_RADIUS_PX, (radiusOf(page) + RING_PX) * k) });
  }
  return pages;
}

const isInWindow = ({ x, y }: Point, width: number, height: number) =>
  x >= -MARGIN_PX && x <= width + MARGIN_PX && y >= -MARGIN_PX && y <= height + MARGIN_PX;

function markLinks(room: LabelRoom, { links, center, transform, width, height }: AnnotationInput): void {
  for (const { source, target } of links) {
    if (!isPlaced(source) || !isPlaced(target)) continue;
    const curve = edgeCurve(source, target, center.x, center.y, center.aspect);
    for (const share of LINK_POINTS) {
      const [x, y] = bezierPoint(curve, share);
      const at = { x: x * transform.k + transform.x, y: y * transform.k + transform.y };
      if (isInWindow(at, width, height)) room.addLinkPoint([source.id, target.id], at);
    }
  }
}

function boxAt({ x, y }: Point, { dx, dy, anchor }: Spot, textPx: number): ScreenBox {
  const start = { start: 0, middle: textPx / 2, end: textPx }[anchor];
  const left = x + dx - start;
  return { left, right: left + textPx, top: y + dy - LABEL.size, bottom: y + dy + 3 };
}

/** The plate is scaled by `k`, so sizes that are fixed on screen are divided by it. */
function write(element: SVGTextElement, text: string, { dx, dy, anchor }: Spot, k: number): void {
  element.textContent = text;
  element.setAttribute("x", String(dx / k));
  element.setAttribute("y", String(dy / k));
  element.setAttribute("text-anchor", anchor);
  element.setAttribute("font-size", String(LABEL.size / k));
  element.style.display = "";
}

function drawLeader(leader: SVGLineElement, radius: number, k: number): void {
  const from = (radius * DIAGONAL) / k;
  const to = (radius + 7) / k;
  const ends = { x1: from, y1: -from, x2: to, y2: -to, "stroke-width": 1 / k };
  for (const [name, value] of Object.entries(ends)) leader.setAttribute(name, String(value));
  leader.style.display = "";
}

/** The strongest ratings in view, as many as `slots`. */
function placeScores(pages: PageOnScreen[], slots: number, room: LabelRoom, k: number): SVGElement[] {
  const written: SVGElement[] = [];
  let left = slots;
  for (const { page, marks, at, radius } of pages) {
    if (left <= 0) break;
    if (page.relevance == null || page.relevance < SCORE_MIN) continue;
    const text = formatScore("nlp", page.relevance);
    const spot: Spot = { dx: radius + 9, dy: -radius - 4, anchor: "start" };
    const box = boxAt(at, spot, textWidth(text, true));
    if (room.linksUnder(box, page.id) === null) continue;
    room.take(box);
    left -= 1;
    write(marks.score, text, spot, k);
    drawLeader(marks.leader, radius, k);
    written.push(marks.score, marks.leader);
  }
  return written;
}

/** Where a page's name may go, best first: along its own spoke, then below, above, right and left. */
export function labelSpots(page: DrawnPage, radius: number): Spot[] {
  const below: Spot = { dx: 0, dy: radius + LABEL_GAP_PX + LABEL.size, anchor: "middle" };
  const above: Spot = { dx: 0, dy: -(radius + LABEL_GAP_PX), anchor: "middle" };
  const right: Spot = { dx: radius + LABEL_GAP_PX, dy: 4, anchor: "start" };
  const left: Spot = { dx: -(radius + LABEL_GAP_PX), dy: 4, anchor: "end" };
  const { tx = 0, ty = 0 } = page;
  const length = Math.hypot(tx, ty);
  const others = [below, above, right, left];
  if (page.depth === 0 || page.isAggregate || length < 1) return others;
  const down = ty / length;
  if (Math.abs(tx / length) <= SIDEWAYS) return down > 0 ? others : [above, below, right, left];
  const beside = tx > 0 ? right : left;
  return [{ ...beside, dy: down * radius * 0.5 + 4 }, ...others];
}

/** The names of the first `count` pages there is room for, and that of the selection. */
function placeLabels(pages: PageOnScreen[], count: number, room: LabelRoom, input: AnnotationInput): SVGElement[] {
  const { selectedId, transform } = input;
  const written: SVGElement[] = [];
  for (const { page, marks, at, radius } of pages) {
    if (written.length >= count && page.id !== selectedId) break;
    const text = labelText(page);
    const textPx = textWidth(text, false);
    let best: { spot: Spot; box: ScreenBox; links: number } | null = null;
    for (const spot of labelSpots(page, radius)) {
      const box = boxAt(at, spot, textPx);
      const links = room.linksUnder(box, page.id);
      if (links === null || (best && links >= best.links)) continue;
      best = { spot, box, links };
      if (links === 0) break;
    }
    if (!best) continue;
    room.take(best.box);
    write(marks.label, text, best.spot, transform.k);
    marks.label.setAttribute("stroke-width", String(3 / transform.k));
    written.push(marks.label);
  }
  return written;
}

/**
 * Placed in one pass, in screen space, once the plate is at rest. The window can carry only so many
 * names (labelCapacity), so the most important pages in view compete for that room. Each piece of
 * writing tries a few places around its page and takes the first that is clear of other writing and
 * of every page; among clear ones it prefers the one crossing the fewest links. Nothing clear, no
 * writing: that is the whole rule. Scores go first (they carry the red encoding), and the selection
 * comes before every other page.
 */
export function placeAnnotations(input: AnnotationInput): void {
  const { transform, dim, selectedId, width, height, shown } = input;
  const capacity = labelCapacity(width, height);
  const room = new LabelRoom();
  const pages = pagesInView(input);
  for (const { page, at, radius } of pages) room.addPage(page.id, at, radius + 1.5);
  markLinks(room, input);

  const rank = ({ page }: PageOnScreen) => (page.id === selectedId ? Infinity : (page.importance ?? 0));
  const competing = pages
    .filter(({ page }) => page.strength === 1 && dim(page.id) === 1)
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, Math.ceil(capacity * CANDIDATES_PER_LABEL));
  const written = new Set([
    ...placeScores(competing, Math.ceil(capacity / 2), room, transform.k),
    ...placeLabels(competing, capacity, room, input),
  ]);

  for (const element of shown) if (!written.has(element)) element.style.display = "none";
  shown.clear();
  for (const element of written) shown.add(element);
}
