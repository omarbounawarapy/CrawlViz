import { formatScore } from "../../shared/lib";
import { SCORE_MIN } from "./graphConstants";
import { LABEL, edgeCurve, labelCapacity } from "./layout";
import { labelText, radiusOf, textWidth } from "./pageText";

// How far outside the viewport, in screen pixels, a page or link still counts.
const MARGIN = 30;

/** Buckets screen boxes by cell, so a label is only checked against what lies near it. */
function createGrid() {
  const CELL = 64;
  const grid = new Map();
  const put = (x, y, w0, h0, item) => {
    for (let i = Math.floor(x / CELL); i <= Math.floor((x + w0) / CELL); i++) {
      for (let j = Math.floor(y / CELL); j <= Math.floor((y + h0) / CELL); j++) {
        const key = i + "," + j;
        (grid.get(key) ?? grid.set(key, []).get(key)).push(item);
      }
    }
  };
  const near = (box) => {
    const out = new Set();
    for (let i = Math.floor(box.l / CELL); i <= Math.floor(box.r / CELL); i++) {
      for (let j = Math.floor(box.t / CELL); j <= Math.floor(box.b / CELL); j++)
        for (const it of grid.get(i + "," + j) ?? []) out.add(it);
    }
    return out;
  };

  return { put, near };
}

function pagesInView(nodes, { x: tx, y: ty, k }, w, h, put) {
  const pages = [];
  for (const d of nodes.values()) {
    if (!Number.isFinite(d.x) || !d.__t) continue;
    const X = d.x * k + tx,
      Y = d.y * k + ty;
    if (X < -MARGIN || X > w + MARGIN || Y < -MARGIN || Y > h + MARGIN) continue;
    const R = Math.max(2.5, (radiusOf(d) + 3.5) * k);
    pages.push({ d, X, Y, R });
    put(X - R - 2, Y - R - 2, 2 * R + 4, 2 * R + 4, { disc: true, id: d.id, X, Y, r: R + 1.5 });
  }
  return pages;
}

/** Marks a few points along each link, so labels can prefer spots that cross fewer of them. */
function markLinks(links, t, center, w, h, put) {
  const { k } = t;
  const { x: ccx, y: ccy, aspect: asp } = center;
  for (const l of links) {
    if (!l.source || !l.target || !Number.isFinite(l.source.x) || !Number.isFinite(l.target.x)) continue;
    const c = edgeCurve(l.source, l.target, ccx, ccy, asp);
    for (const u of [0.2, 0.4, 0.6, 0.8]) {
      const v = 1 - u;
      const px = (v * v * v * c[0] + 3 * v * v * u * c[2] + 3 * v * u * u * c[4] + u * u * u * c[6]) * k + t.x;
      const py = (v * v * v * c[1] + 3 * v * v * u * c[3] + 3 * v * u * u * c[5] + u * u * u * c[7]) * k + t.y;
      if (px > -MARGIN && px < w + MARGIN && py > -MARGIN && py < h + MARGIN)
        put(px, py, 0, 0, { pt: true, x: px, y: py, a: l.source.id, b: l.target.id });
    }
  }
}

/** Tests boxes against the pages, the links and the annotations placed so far: -1 is blocked, else links crossed. */
function createPlacer(near) {
  const placed = [];
  const clearance = (box, own) => {
    const pad = 3;
    for (const q of placed)
      if (!(box.r + pad < q.l || box.l - pad > q.r || box.b + pad < q.t || box.t - pad > q.b)) return -1;
    let edgeHits = 0;
    for (const it of near(box)) {
      if (it.disc) {
        if (it.id === own) continue;
        const nx = Math.max(box.l, Math.min(it.X, box.r)),
          ny = Math.max(box.t, Math.min(it.Y, box.b));
        if (Math.hypot(nx - it.X, ny - it.Y) < it.r) return -1;
      } else if (it.a !== own && it.b !== own && it.x > box.l && it.x < box.r && it.y > box.t && it.y < box.b)
        edgeHits += 1;
    }
    return edgeHits;
  };
  return { clearance, place: (box) => placed.push(box) };
}

const boxOf = (X, Y, dx, dy, anchor, tw) => {
  const x = X + dx;
  const l = anchor === "start" ? x : anchor === "end" ? x - tw : x - tw / 2;
  return { l, r: l + tw, t: Y + dy - LABEL.size, b: Y + dy + 3 };
};

function showScore(p, txt, dx, dy, k) {
  const T = p.d.__t;
  T.score.textContent = txt;
  T.score.setAttribute("x", dx / k);
  T.score.setAttribute("y", dy / k);
  T.score.setAttribute("font-size", LABEL.size / k);
  T.score.style.display = null;
  T.leader.setAttribute("x1", (p.R * 0.71) / k);
  T.leader.setAttribute("y1", -(p.R * 0.71) / k);
  T.leader.setAttribute("x2", (p.R + 7) / k);
  T.leader.setAttribute("y2", -(p.R + 7) / k);
  T.leader.setAttribute("stroke-width", 1 / k);
  T.leader.style.display = null;
}

function placeScores(top, slots, k, { clearance, place }, keep) {
  // scores: the strongest ratings in view
  let nScores = 0;
  for (const p of top) {
    if (nScores >= slots) break;
    const rel = p.d.__rel;
    if (rel == null || rel < SCORE_MIN) continue;
    const txt = formatScore("nlp", rel);
    const tw = textWidth(txt, true);
    const dx = p.R + 9,
      dy = -p.R - 4;
    const box = boxOf(p.X, p.Y, dx, dy, "start", tw);
    if (clearance(box, p.d.id) < 0) continue;
    place(box);
    nScores += 1;
    showScore(p, txt, dx, dy, k);
    keep.add(p.d.__t.score);
    keep.add(p.d.__t.leader);
  }
}

/** Where a page's label may go, best first: along its own spoke, then below, above, right and left. */
function labelSpots(p) {
  const g = 4;
  const below = { dx: 0, dy: p.R + g + 11, anchor: "middle" };
  const above = { dx: 0, dy: -(p.R + g), anchor: "middle" };
  const right = { dx: p.R + g, dy: 4, anchor: "start" };
  const left = { dx: -(p.R + g), dy: 4, anchor: "end" };
  const len = Math.hypot(p.d.tx ?? 0, p.d.ty ?? 0);
  const ux = len > 1 ? p.d.tx / len : 0,
    uy = len > 1 ? p.d.ty / len : 1;
  const sideways = Math.abs(ux) > 0.35;
  const spoke =
    p.d.depth === 0 || p.d.isAggregate || len < 1
      ? below
      : sideways
        ? { dx: Math.sign(ux) * (p.R + g), dy: uy * p.R * 0.5 + 4, anchor: ux > 0 ? "start" : "end" }
        : uy > 0
          ? below
          : above;
  return [spoke, below, above, right, left];
}

function showLabel(p, txt, spot, k) {
  const T = p.d.__t;
  T.label.textContent = txt;
  T.label.setAttribute("x", spot.dx / k);
  T.label.setAttribute("y", spot.dy / k);
  T.label.setAttribute("text-anchor", spot.anchor);
  T.label.setAttribute("font-size", LABEL.size / k);
  T.label.setAttribute("stroke-width", 3 / k);
  T.label.style.display = null;
}

function placeLabels(top, cap, sel, k, { clearance, place }, keep) {
  // labels, most important first, up to the room the viewport has
  let nLabels = 0;
  for (const p of top) {
    const isSel = p.d.id === sel;
    if (nLabels >= cap && !isSel) break;
    const txt = labelText(p.d);
    const tw = textWidth(txt, false);
    let best = null;
    for (const c of labelSpots(p)) {
      const box = boxOf(p.X, p.Y, c.dx, c.dy, c.anchor, tw);
      const e = clearance(box, p.d.id);
      if (e < 0) continue;
      if (!best || e < best.e) best = { c, box, e };
      if (e === 0) break;
    }
    if (!best) continue;
    place(best.box);
    nLabels += 1;
    showLabel(p, txt, best.c, k);
    keep.add(p.d.__t.label);
  }
}

/**
 * Placed in one pass, in screen space, once the plate is at rest. The viewport can carry only so
 * many labels (labelCapacity), so the most important pages in view compete for that room. Each
 * annotation tries a few positions around its page and takes the first that is clear of other
 * annotations and of every page; among clear ones it prefers the one crossing the fewest edges.
 * Nothing clear, no annotation: that is the whole rule. Scores go first (they carry the red
 * encoding), the selection is always labelled.
 */
export function placeAnnotations({
  nodes,
  links,
  transform: t,
  center,
  dim,
  selectedId: sel,
  width: w,
  height: h,
  shown,
}) {
  const { k } = t;
  const cap = labelCapacity(w, h);
  const { put, near } = createGrid();
  const pages = pagesInView(nodes, t, w, h, put);
  markLinks(links, t, center, w, h, put);
  const pool = pages.filter((p) => p.d.__vis === 1 && dim(p.d.id) === 1);
  const rank = (p) => (p.d.id === sel ? Infinity : p.d.imp);
  pool.sort((a, b) => rank(b) - rank(a));
  const top = pool.slice(0, Math.ceil(cap * 1.6));

  const keep = new Set();
  const placer = createPlacer(near);
  placeScores(top, Math.ceil(cap / 2), k, placer, keep);
  placeLabels(top, cap, sel, k, placer, keep);

  for (const e of shown) if (!keep.has(e)) e.style.display = "none";
  shown.clear();
  for (const e of keep) shown.add(e);
}
