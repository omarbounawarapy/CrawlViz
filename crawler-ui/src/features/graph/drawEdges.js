import { activeColors } from "../../shared/theme";
import { ARROW_MIN_PX } from "./graphConstants";
import { edgeCurve } from "./layout";

/** `heads` is a flat list of x, y pairs: where each link's last stretch starts, then its end. */
function drawArrowheads(ctx, heads, k) {
  ctx.beginPath();
  for (let i = 0; i < heads.length; i += 4) {
    const dx = heads[i + 2] - heads[i],
      dy = heads[i + 3] - heads[i + 1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len,
      uy = dy / len;
    const tipX = heads[i + 2] - ux * 14 * k,
      tipY = heads[i + 3] - uy * 14 * k;
    const size = 7 * Math.min(k, 1.2);
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - ux * size + uy * size * 0.5, tipY - uy * size - ux * size * 0.5);
    ctx.lineTo(tipX - ux * size - uy * size * 0.5, tipY - uy * size + ux * size * 0.5);
    ctx.closePath();
  }
  ctx.fill();
}

/**
 * Draws the links on the canvas `cv`, under the SVG. A rule is a hairline: one screen pixel at every
 * zoom. Links in view are drawn at full strength so each one keeps 3:1 against the paper
 * (WCAG 1.4.11); only links outside the selected neighbourhood (`dim`) fade back.
 */
export function drawEdges(cv, { links, transform: t, dim, center: { x: ccx, y: ccy, aspect: asp } }) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth,
    h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const { edge, stageScored: arrow } = activeColors();
  ctx.strokeStyle = edge;
  ctx.fillStyle = arrow;
  ctx.lineWidth = 1;
  for (const pass of [1, 0]) {
    ctx.globalAlpha = pass === 1 ? 1 : 0.12;
    ctx.beginPath();
    const heads = [];

    for (const l of links) {
      const s = l.source,
        g = l.target;
      if (!s || !g || !Number.isFinite(s.x) || !Number.isFinite(g.x)) continue;
      const c = edgeCurve(s, g, ccx, ccy, asp);
      const X = (i) => c[i] * t.k + t.x,
        Y = (i) => c[i] * t.k + t.y;
      const xs = [X(0), X(2), X(4), X(6)],
        ys = [Y(1), Y(3), Y(5), Y(7)];
      if (xs.every((v) => v < 0) || xs.every((v) => v > w) || ys.every((v) => v < 0) || ys.every((v) => v > h))
        continue;
      const full = Math.min(dim(s.id), dim(g.id)) === 1;
      if (full !== (pass === 1)) continue;
      ctx.moveTo(xs[0], ys[0]);
      ctx.bezierCurveTo(xs[1], ys[1], xs[2], ys[2], xs[3], ys[3]);
      // An arrowhead needs room to be read: only on links long enough on screen to carry one.
      if (pass === 1 && Math.hypot(xs[3] - xs[0], ys[3] - ys[0]) >= ARROW_MIN_PX)
        heads.push(xs[2], ys[2], xs[3], ys[3]);
    }
    ctx.stroke();
    if (heads.length) drawArrowheads(ctx, heads, t.k);
  }
  ctx.globalAlpha = 1;
}
