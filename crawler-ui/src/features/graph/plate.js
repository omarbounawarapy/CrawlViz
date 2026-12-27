import * as d3 from "d3";
import { placeAnnotations } from "./annotations";
import { drawEdges } from "./drawEdges";
import { MAX_ANIMATED, ZOOM_MAX, ZOOM_MIN } from "./graphConstants";
import { fitTransform } from "./layout";
import { onceSettled } from "./onceSettled";
import { ghostKey } from "./pageText";

// Names and scores wait for the plate to rest, but while pages keep coming no longer than this.
const WRITING_PATIENCE_MS = 1000;

/**
 * The d3 side of the graph: it owns the drawn pages, their positions and the zoom, and React only
 * tells it what to show. `svgEl` holds the pages and `canvasEl`, under it, the links.
 */
export function createPlate({ svgEl, canvasEl, onZoom, onBackgroundClick }) {
  const svg = d3.select(svgEl);
  const W = svgEl.clientWidth || 800;
  const H = svgEl.clientHeight || 500;
  svg.selectAll("*").remove();

  const plate = {
    nodes: new Map(), // id -> the page as drawn, with its position
    links: [],
    ghostsByParent: new Map(),
    dim: () => 1,
    transform: d3.zoomIdentity,
    center: { x: W / 2, y: H / 2, aspect: 1.5 },
    selectedId: null,
    roverId: null, // the page that holds the graph's one tab stop
    userZoomed: false,
  };

  const container = svg.append("g").attr("class", "container");
  plate.container = container;
  // Skipped-link marks are drawn detail; each page's name carries their counts instead.
  container.append("g").attr("class", "ghosts").attr("aria-hidden", "true");
  container.append("g").attr("class", "nodes");

  // ── Edges live on a canvas under the SVG: thousands of <line>s are the most
  // expensive thing the plate can draw, and a canvas redraws them in one pass.
  let drawQueued = false;
  const redrawEdges = () => {
    drawQueued = false;
    if (!canvasEl) return;
    drawEdges(canvasEl, {
      links: plate.links,
      transform: plate.transform,
      dim: plate.dim,
      center: plate.center,
    });
  };
  const scheduleDraw = () => {
    if (!drawQueued) {
      drawQueued = true;
      requestAnimationFrame(redrawEdges);
    }
  };

  // ── Viewport culling: pages outside the window are not laid out or painted.
  let cullQueued = false;
  const cull = () => {
    cullQueued = false;
    const all = plate.nodes.size;
    const t = plate.transform;
    const w = svgEl.clientWidth || W,
      h = svgEl.clientHeight || H;
    const m = 80;
    const x0 = (-t.x - m) / t.k,
      x1 = (w - t.x + m) / t.k,
      y0 = (-t.y - m) / t.k,
      y1 = (h - t.y + m) / t.k;
    svg.selectAll("g.node-group").each(function (d) {
      const off = all > MAX_ANIMATED && Number.isFinite(d.x) && (d.x < x0 || d.x > x1 || d.y < y0 || d.y > y1);
      if (off !== !!d._culled) {
        d._culled = off;
        this.style.display = off ? "none" : null;
      }
    });
  };
  const scheduleCull = () => {
    if (!cullQueued) {
      cullQueued = true;
      requestAnimationFrame(cull);
    }
  };

  // The score and label elements on show, so the next pass can hide the ones it drops.
  const shown = new Set();
  const annotate = () => {
    placeAnnotations({
      nodes: plate.nodes,
      links: plate.links,
      transform: plate.transform,
      center: plate.center,
      dim: plate.dim,
      selectedId: plate.selectedId,
      width: svgEl.clientWidth,
      height: svgEl.clientHeight,
      shown,
    });
  };
  const writing = onceSettled(annotate, WRITING_PATIENCE_MS);
  const scheduleAnnotate = (ms = 60) => writing.ask(ms);

  const zoom = d3
    .zoom()
    .scaleExtent([ZOOM_MIN, ZOOM_MAX])
    .extent(() => [
      [0, 0],
      [svgEl.clientWidth || W, svgEl.clientHeight || H],
    ])
    .on("start", (e) => {
      if (e.sourceEvent) plate.userZoomed = true;
    })
    .on("zoom", (e) => {
      plate.transform = e.transform;
      container.attr("transform", e.transform);
      onZoom(e.transform.k);
      scheduleDraw();
      scheduleCull();
      scheduleAnnotate();
    });
  svg.call(zoom);
  svg.on("click", () => onBackgroundClick && onBackgroundClick());

  // Keep the whole graph in view until the user pans or zooms themselves. It fits to where the pages
  // are going (their goals), not to where they happen to be mid-move.
  const fitToView = () => {
    const pts = [];
    for (const n of plate.nodes.values()) {
      const x = n.gx ?? n.x,
        y = n.gy ?? n.y;
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y });
    }
    if (pts.length === 0) return;
    const w = svgEl.clientWidth || W,
      h = svgEl.clientHeight || H;
    const { k, tx, ty } = fitTransform(pts, w, h);
    svg.transition().duration(300).call(zoom.transform, d3.zoomIdentity.translate(tx, ty).scale(k));
  };

  // ── Layout engine ────────────────────────────────────────────────────────────
  // The layout is deterministic: the radial tree gives every page a goal (gx, gy). Moving to new goals
  // is a short eased tween from where each page is now, not a physics settle, so it always ends exactly
  // on the goals. (A force simulation that stops early leaves pages half-way, with links looping back
  // on themselves: that is what made folding and unfolding messy.)
  const engine = { raf: 0, start: 0, dur: 0 };
  const paint = () => {
    container
      .select(".nodes")
      .selectAll("g.node-group")
      .attr("transform", (d) => `translate(${d.x},${d.y})`);
    // Ghosts ride along their parent, fanned out at a small fixed radius.
    container
      .select(".ghosts")
      .selectAll("g.ghost-group")
      .attr("transform", (d) => {
        const parent = plate.nodes.get(d.parent_id);
        const px = parent?.x ?? 0,
          py = parent?.y ?? 0;
        const siblings = plate.ghostsByParent.get(d.parent_id) || [d];
        const idx = siblings.findIndex((s) => ghostKey(s) === ghostKey(d));
        const angle = (2 * Math.PI * Math.max(idx, 0)) / Math.max(siblings.length, 1) - Math.PI / 2;
        const r = 24;
        return `translate(${px + r * Math.cos(angle)},${py + r * Math.sin(angle)})`;
      });
    scheduleDraw();
  };
  const finish = () => {
    if (!plate.userZoomed) fitToView();
    scheduleCull();
    scheduleAnnotate(0);
  };
  const step = (now) => {
    const p = engine.dur ? Math.min(1, (now - engine.start) / engine.dur) : 1;
    const e = 1 - Math.pow(1 - p, 3);
    for (const n of plate.nodes.values()) {
      if (n.dragging || n.gx == null) continue;
      n.x = n.x0 + (n.gx - n.x0) * e;
      n.y = n.y0 + (n.gy - n.y0) * e;
    }
    paint();
    if (p < 1) engine.raf = requestAnimationFrame(step);
    else {
      engine.raf = 0;
      finish();
    }
  };
  Object.assign(plate, {
    // Point every page at its new goal and move there over `dur` ms (0 places them at once).
    retarget(dur) {
      const { x: cx, y: cy } = plate.center;
      for (const n of plate.nodes.values()) {
        if (n.tx == null) continue;
        n.gx = cx + n.tx;
        n.gy = cy + n.ty;
        if (!Number.isFinite(n.x)) {
          n.x = n.gx;
          n.y = n.gy;
        }
        n.x0 = n.x;
        n.y0 = n.y;
      }
      engine.dur = dur;
      engine.start = performance.now();
      if (!plate.userZoomed) fitToView();
      if (!engine.raf) engine.raf = requestAnimationFrame(step);
    },
    paint,
    // Zoom utility: step in or out about the middle of the view, fit the whole plate, or centre on a page.
    zoomBy(factor) {
      plate.userZoomed = true;
      svg
        .transition()
        .duration(180)
        .call(zoom.scaleBy, factor, [svgEl.clientWidth / 2, svgEl.clientHeight / 2]);
    },
    fit() {
      plate.userZoomed = false;
      fitToView();
    },
    focusOn(id) {
      const n = plate.nodes.get(id);
      if (!n || !Number.isFinite(n.x)) return;
      const k = Math.min(ZOOM_MAX, Math.max(plate.transform.k, 1));
      plate.userZoomed = true;
      svg
        .transition()
        .duration(300)
        .call(
          zoom.transform,
          d3.zoomIdentity.translate(svgEl.clientWidth / 2 - k * n.x, svgEl.clientHeight / 2 - k * n.y).scale(k),
        );
    },

    // Move the tab stop to a page and focus it, panning it into view if it is off screen.
    focusPage(id) {
      const el = svgEl.querySelector(`g.node-group[data-node-id="${CSS.escape(String(id))}"]`);
      if (!el) return;
      svgEl.querySelectorAll('g.node-group[tabindex="0"]').forEach((g) => g.setAttribute("tabindex", "-1"));
      el.setAttribute("tabindex", "0");
      plate.roverId = id;
      const n = plate.nodes.get(id);
      const t = plate.transform;
      if (n && Number.isFinite(n.x)) {
        const X = n.x * t.k + t.x,
          Y = n.y * t.k + t.y;
        if (X < 24 || Y < 24 || X > svgEl.clientWidth - 24 || Y > svgEl.clientHeight - 24) plate.focusOn(id);
      }
      if (el.style.display === "none") el.style.display = null;
      el.focus();
    },
    redraw: scheduleDraw,
    cull: scheduleCull,
    annotate: scheduleAnnotate,
    destroy() {
      ro?.disconnect();
      clearTimeout(resizeTimer);
      writing.cancel();
      if (engine.raf) cancelAnimationFrame(engine.raf);
      engine.raf = 0;
    },
  });

  // Docking the annotation panel narrows the canvas: keep the graph centred in what is left.
  let resizeTimer;
  const ro =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          clearTimeout(resizeTimer);
          resizeTimer = setTimeout(() => {
            if (!plate.userZoomed) fitToView();
            scheduleDraw();
            scheduleAnnotate();
          }, 120);
        });
  ro?.observe(svgEl);
  return plate;
}
