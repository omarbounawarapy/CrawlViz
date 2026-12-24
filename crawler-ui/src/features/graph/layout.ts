// Where the graph plate puts its pages and links. No DOM, no d3 selections: testable on its own.
import type { GraphNodes, Point } from "./graphTypes";

// Radial tree layout. The crawl is a tree (every page has the one page it was found on),
// so each page gets a ring by depth and an angular sector inside its parent's sector.
// Sector widths use a damped weight (leaves^WEIGHT_DAMPING), so a subtree that keeps growing
// nudges its neighbours instead of shoving them around the circle while you watch.
// Returns id -> {x, y} around (0, 0).
export function radialTreeTargets(nodes: GraphNodes, aspect = DEFAULT_ASPECT): Map<string, Point> {
  const kids = new Map<string, string[]>();
  const roots: string[] = [];
  for (const n of nodes.values()) {
    const p = n.parent_id && n.parent_id !== n.node_id && nodes.has(n.parent_id) ? n.parent_id : null;
    if (p) {
      const siblings = kids.get(p);
      if (siblings) siblings.push(n.node_id);
      else kids.set(p, [n.node_id]);
    } else roots.push(n.node_id);
  }
  const leavesOf = new Map<string, number>();
  const depthOf = new Map<string, number>();
  let maxDepth = 1;
  // Iterative post-order, so a deep crawl cannot overflow the call stack.
  const order: string[] = [];
  const stack = roots.map((r): [id: string, depth: number] => [r, 0]);
  const seen = new Set<string>();
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [id, d] = next;
    if (seen.has(id)) continue;
    seen.add(id);
    depthOf.set(id, d);
    if (d > maxDepth) maxDepth = d;
    order.push(id);
    for (const c of kids.get(id) ?? []) stack.push([c, d + 1]);
  }
  for (const id of [...order].reverse()) {
    const cs = (kids.get(id) ?? []).filter((c) => seen.has(c));
    leavesOf.set(id, cs.length === 0 ? 1 : cs.reduce((sum, c) => sum + (leavesOf.get(c) ?? 1), 0));
  }
  // Each ring is as far out as it needs to be for the pages on it to keep their distance: the
  // radius at depth d grows with how many pages sit at depth d, and never less than a step
  // beyond the ring inside it. A dense level spreads outward instead of piling up.
  // With several seeds the first ring is theirs, so every depth sits one ring further out.
  const shift = roots.length === 1 ? 0 : 1;
  const rings = maxDepth + shift;
  const perRing = new Array<number>(rings + 1).fill(0);
  for (const id of order) {
    const ring = (depthOf.get(id) ?? 0) + shift;
    perRing[ring] = (perRing[ring] ?? 0) + 1;
  }
  const radiusAt = [0];
  let radius = 0;
  for (const pages of perRing.slice(1)) {
    radius = Math.max(radius + RING_STEP_PX, (pages * PITCH_PX) / (2 * Math.PI));
    radiusAt.push(radius);
  }
  const weight = (id: string) => Math.pow(leavesOf.get(id) ?? 1, WEIGHT_DAMPING);
  const out = new Map<string, Point>();
  const place = (id: string, a0: number, a1: number) => {
    const d = depthOf.get(id) ?? 0;
    const mid = (a0 + a1) / 2 - Math.PI / 2;
    // A lone seed sits at the centre; with several seeds the first ring is their ring.
    const r = radiusAt[d + shift] ?? 0;
    out.set(id, { x: Math.cos(mid) * r * aspect, y: Math.sin(mid) * r });
    const cs = (kids.get(id) ?? []).filter((c) => depthOf.get(c) === d + 1);
    const total = cs.reduce((sum, c) => sum + weight(c), 0) || 1;
    let a = a0;
    for (const c of cs) {
      const w = ((a1 - a0) * weight(c)) / total;
      place(c, a, a + w);
      a += w;
    }
  };
  const rootTotal = roots.reduce((sum, r) => sum + weight(r), 0) || 1;
  let a = 0;
  for (const r of roots) {
    const w = (2 * Math.PI * weight(r)) / rootTotal;
    place(r, a, a + w);
    a += w;
  }
  return out;
}

// ── What a screen can show ──────────────────────────────────────────────────
//
// Everything that decides how much of the plate is drawn comes from three physical facts, named
// once here, instead of a thicket of thresholds:
//   PITCH_PX      the layout keeps neighbouring pages this far apart (container px at zoom 1)
//   MIN_PITCH_PX  a page disc is 10 to 22px across; closer than 20px apart and neighbours touch
//   LABEL         a label's typical box on screen (px), and how much of the screen labels may fill
// A plate is *legible* when its whole-plate zoom keeps pages MIN_PITCH_PX apart. When it is not,
// the least important pages fold into counted nodes until it is.

/** The aspect the layout is stretched to: the canvas is wider than tall, and labels need horizontal room. */
export function aspectOf(w: number, h: number): number {
  return Math.min(2.2, Math.max(1.2, (w || 1) / Math.max(h || 1, 1)));
}

/** The stretch used before the canvas has been measured. */
export const DEFAULT_ASPECT = 1.5;
export const PITCH_PX = 30;
export const MIN_PITCH_PX = 20;
// A ring sits at least this far outside the one inside it.
const RING_STEP_PX = 72;
const WEIGHT_DAMPING = 0.95;
export const LABEL = { w: 84, h: 14, fill: 0.25, size: 11 };
export const FIT = {
  padX: 48,
  padTop: 64,
  padBottom: 56,
  marginX: 70,
  marginTop: 34,
  marginBottom: 40,
  maxK: 1.6,
  minK: 0.02,
};

// How many labels the viewport can carry before they stop being readable.
export function labelCapacity(w: number, h: number): number {
  return Math.max(8, Math.floor((w * h * LABEL.fill) / (LABEL.w * LABEL.h)));
}

export interface FitTransform {
  k: number;
  tx: number;
  ty: number;
}

// The zoom and offset that show every point (with room for labels) inside the viewport.
export function fitTransform(points: readonly Point[], w: number, h: number): FitTransform {
  if (!points.length) return { k: 1, tx: w / 2, ty: h / 2 };
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const p of points) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  x0 -= FIT.marginX;
  x1 += FIT.marginX;
  y0 -= FIT.marginTop;
  y1 += FIT.marginBottom;
  const availH = h - FIT.padTop - FIT.padBottom;
  const k = Math.min(FIT.maxK, Math.max(FIT.minK, Math.min((w - FIT.padX * 2) / (x1 - x0), availH / (y1 - y0))));
  return { k, tx: w / 2 - (k * (x0 + x1)) / 2, ty: FIT.padTop + availH / 2 - (k * (y0 + y1)) / 2 };
}

/** A cubic curve: start, two control points and end, as x, y pairs. */
export type EdgeCurve = [
  x0: number,
  y0: number,
  cx1: number,
  cy1: number,
  cx2: number,
  cy2: number,
  x1: number,
  y1: number,
];

// A link drawn the way a radial tree is drawn: out along the parent's spoke, across at the middle
// ring, in along the child's spoke. Siblings share the start of their path and then fan out, so
// edges read as branches instead of piling up as near-parallel straight lines. The spokes are read
// from where the two pages are *now* (around the centre cx, cy, with the layout's `aspect`
// stretch undone), so a link is always consistent with its endpoints, including while pages are
// moving. Returns [x0, y0, cx1, cy1, cx2, cy2, x1, y1] in container coordinates.
export function edgeCurve(s: Point, g: Point, cx: number, cy: number, aspect: number): EdgeCurve {
  const sr = Math.hypot((s.x - cx) / aspect, s.y - cy),
    gr = Math.hypot((g.x - cx) / aspect, g.y - cy);
  const gA = Math.atan2(g.y - cy, (g.x - cx) / aspect);
  const sA = sr < 1 ? gA : Math.atan2(s.y - cy, (s.x - cx) / aspect);
  const rm = (sr + gr) / 2;
  return [
    s.x,
    s.y,
    cx + Math.cos(sA) * rm * aspect,
    cy + Math.sin(sA) * rm,
    cx + Math.cos(gA) * rm * aspect,
    cy + Math.sin(gA) * rm,
    g.x,
    g.y,
  ];
}

export function bezierPoint(c: EdgeCurve, t: number): [x: number, y: number] {
  const u = 1 - t;
  const a = u * u * u,
    b = 3 * u * u * t,
    d = 3 * u * t * t,
    e = t * t * t;
  return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]];
}
