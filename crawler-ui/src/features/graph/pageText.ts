import { getTheme } from "../../theme";
import { pageName } from "../../shared/lib";
import type { GraphNode } from "./graphTypes";
import { LABEL } from "./layout";

const theme = getTheme();
const STAGE_ORDER = ["CREATED", "FETCHED", "FILTERED", "SCORED", "EXPANDED"];

// Page geometry, in container units at zoom 1.
export function radiusOf(d: GraphNode): number {
  if (d.isAggregate) return 6 + Math.min(8, Math.log2(Math.max(d.count, 1)));
  if (d.depth === 0) return 11;
  const i = STAGE_ORDER.indexOf(d.state ?? "");
  return 5 + Math.max(i, 0) * 1.5;
}

export function labelText(d: GraphNode): string {
  if (d.isAggregate) return d.url ?? "";
  const name = pageName(d.url || d.node_id);
  return name.length > 22 ? name.slice(0, 21) + "…" : name;
}

// Annotation text lives in screen space: a fixed size on screen at every zoom, placed by arithmetic on
// screen boxes. Its width is measured once per string.
let measureCtx: CanvasRenderingContext2D | null | undefined;
function measurer(): CanvasRenderingContext2D | null {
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
const widthCache = new Map<string, number>();
export function textWidth(str: string, bold: boolean): number {
  const key = (bold ? "b" : "n") + str;
  let w = widthCache.get(key);
  if (w == null) {
    const ctx = measurer();
    if (ctx) {
      const [weight, family] = bold ? ["600", theme.typography.fontData] : ["400", theme.typography.fontMono];
      ctx.font = `${weight} ${String(LABEL.size)}px ${family}`;
      w = ctx.measureText(str).width;
    } else w = 0;
    if (!w) w = str.length * LABEL.size * 0.6;
    widthCache.set(key, w);
  }
  return w;
}

export function ghostKey(c: { parent_id: string; url: string }): string {
  return `${c.parent_id}::${c.url}`;
}
