import { getTheme } from "../../theme";
import { LABEL } from "./layout";

const theme = getTheme();
const STAGE_ORDER = ["CREATED", "FETCHED", "FILTERED", "SCORED", "EXPANDED"];

export function safeDecode(t) {
  try {
    return decodeURIComponent(t);
  } catch {
    return t;
  }
}

// Page geometry, in container units at zoom 1.
export function radiusOf(d) {
  if (d.isAggregate) return 6 + Math.min(8, Math.log2(Math.max(d.count, 1)));
  if (d.depth === 0) return 11;
  const i = STAGE_ORDER.indexOf(d.state);
  return 5 + Math.max(i, 0) * 1.5;
}

export function labelText(d) {
  if (d.isAggregate) return d.url;
  const url = d.url || d.id;
  const parts = url.split("/").filter(Boolean);
  const last = safeDecode(parts[parts.length - 1] || url).replace(/_/g, " ");
  return last.length > 22 ? last.slice(0, 21) + "…" : last;
}

// Annotation text lives in screen space: a fixed size on screen at every zoom, placed by arithmetic on
// screen boxes. Its width is measured once per string.
let measureCtx;
function measurer() {
  if (measureCtx === undefined) {
    // jsdom has no canvas; there the estimate below stands in.
    const real = typeof navigator !== "undefined" && !/jsdom/i.test(navigator.userAgent);
    try {
      measureCtx = real ? document.createElement("canvas").getContext("2d") : null;
    } catch {
      measureCtx = null;
    }
  }
  return measureCtx;
}
const widthCache = new Map();
export function textWidth(str, bold) {
  const key = (bold ? "b" : "n") + str;
  let w = widthCache.get(key);
  if (w == null) {
    const ctx = measurer();
    if (ctx) {
      ctx.font = `${bold ? 600 : 400} ${LABEL.size}px ${bold ? theme.typography.fontData : theme.typography.fontMono}`;
      w = ctx.measureText(str).width;
    } else w = 0;
    if (!w) w = str.length * LABEL.size * 0.6;
    widthCache.set(key, w);
  }
  return w;
}

export const STATE_WORD = {
  CREATED: "found",
  FETCHED: "fetched",
  FILTERED: "filtered",
  SCORED: "scored",
  EXPANDED: "expanded",
};

export function ghostKey(c) {
  return `${c.parent_id}::${c.url}`;
}
