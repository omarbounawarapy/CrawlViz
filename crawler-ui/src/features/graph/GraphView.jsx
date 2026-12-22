import { useRef, useEffect, useMemo, useState, useDeferredValue } from "react";
import { formatCount, formatDecimal } from "../../shared/lib";
import * as d3 from "d3";
import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";
import { placeAnnotations } from "./annotations";
import { drawEdges } from "./drawEdges";
import GraphControls from "./GraphControls";
import Legend from "./Legend";
import ZoomControls from "./ZoomControls";
import {
  AGGREGATE_IMPORTANCE,
  ARROW_MIN_PX,
  MAX_ANIMATED,
  SCORE_MIN,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
} from "./graphConstants";
import { STATE_WORD, radiusOf, safeDecode } from "./pageText";
import {
  radialTreeTargets,
  chooseView,
  depthsOf,
  importanceOf,
  relevanceOf,
  aspectOf,
  fitTransform,
  MIN_PITCH_PX,
} from "./layout";

const theme = getTheme();
const styles = createComponentStyles(theme);

const REL = theme.colors.relevance;

function ghostKey(c) {
  return `${c.parent_id}::${c.url}`;
}

/**
 * The crawl plate. For the keyboard it is one tab stop: the focused page holds tabindex 0
 * (roving tabindex), arrow keys walk the tree (Up: parent, Down: first child, Left/Right:
 * siblings, Home: seed), Enter or Space selects. Zoom keys (+, -, 0, F) work only while focus
 * is inside the graph, so they never capture typing elsewhere (WCAG 2.1.4).
 * `heading` names the view for screen readers when the page has no other h1 for it.
 * `annotationId` is the id of the panel that describes the selection; a button jumps to it.
 */
export default function GraphView({
  nodes,
  edges,
  candidates = [],
  replayIndex,
  onNodeClick,
  onBackgroundClick,
  selectedNodeId,
  heading,
  annotationId,
}) {
  const svgRef = useRef(null);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const graphWrapRef = useRef(null);
  const nodeMapRef = useRef(new Map());
  const zoomRef = useRef(null);
  const userZoomed = useRef(false);
  const cleanupRef = useRef(null);
  const ghostsByParentRef = useRef(new Map());
  const linksRef = useRef([]);
  const dimRef = useRef(() => 1);
  const transformRef = useRef(d3.zoomIdentity);
  const drawRef = useRef(() => {});
  const cullRef = useRef(() => {});
  const annotateRef = useRef(() => {});
  const centerRef = useRef({ x: 0, y: 0, aspect: 1.5 });
  const selectedRef = useRef(null);
  const roverRef = useRef(null); // id of the page that holds the graph's one tab stop
  const keyNavRef = useRef(() => {});

  const [showCandidates, setShowCandidates] = useState(true);
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set());
  const [size, setSize] = useState({ w: 1200, h: 600 });
  const [zoomK, setZoomK] = useState(1);

  // The viewport decides how much of a big crawl can be legible, so the view needs its size.
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (w && h) setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const maxPriority = useMemo(() => {
    let max = 0;
    for (const n of nodes.values()) if (typeof n.priority === "number" && n.priority > max) max = n.priority;
    return max;
  }, [nodes]);

  const fillFor = (d) =>
    d.isAggregate ? theme.colors.background.primary : theme.colors.state[d.state] || theme.colors.state.CREATED;

  // Neighborhood of the selected node: itself, its ancestor chain to root,
  // and its direct children -- everything else dims.
  const neighborhood = useMemo(() => {
    if (!selectedNodeId) return null;
    const ids = new Set([selectedNodeId]);
    let cur = nodes.get(selectedNodeId);
    while (cur?.parent_id) {
      ids.add(cur.parent_id);
      cur = nodes.get(cur.parent_id);
    }
    for (const n of nodes.values()) if (n.parent_id === selectedNodeId) ids.add(n.node_id);
    return ids;
  }, [selectedNodeId, nodes]);

  const searchLower = search.trim().toLowerCase();
  selectedRef.current = selectedNodeId;
  const matchCount = useMemo(() => {
    if (!searchLower) return 0;
    let n = 0;
    for (const v of nodes.values()) if ((v.url || "").toLowerCase().includes(searchLower)) n += 1;
    return n;
  }, [nodes, searchLower]);
  // Skipped and trusted links per page, so a page's spoken name says what the marks around it say.
  const ghostCounts = useMemo(() => {
    const m = new Map();
    for (const c of candidates) {
      const e = m.get(c.parent_id) ?? { dropped: 0, trusted: 0 };
      if (c.decision === "dropped") e.dropped += 1;
      else e.trusted += 1;
      m.set(c.parent_id, e);
    }
    return m;
  }, [candidates]);

  // What to draw. The whole crawl if it stays legible at the zoom that fits it on screen; otherwise
  // the pinned pages plus as many of the most important others as still leave it legible. The heavy
  // part runs at lower priority, so streaming stays responsive.
  const dNodes = useDeferredValue(nodes);
  const dEdges = useDeferredValue(edges);
  const auto = useMemo(
    () =>
      chooseView(dNodes, dEdges, {
        showAll: false,
        expanded,
        selectedId: selectedNodeId,
        neighborhood,
        search: searchLower,
        maxPriority,
        viewport: size,
        aspect: aspectOf(size.w, size.h),
      }),
    [dNodes, dEdges, expanded, selectedNodeId, neighborhood, searchLower, maxPriority, size],
  );
  const folding = auto.folded && !showAll;
  const view = showAll ? { nodes: dNodes, edges: dEdges, hidden: 0, folded: false, pitchPx: 0 } : auto;
  const vNodes = view.nodes;
  const vEdges = view.edges;
  const animate = vNodes.size <= MAX_ANIMATED;

  // Candidates whose URL hasn't (yet) been promoted to a real node --
  // avoids drawing a ghost and a real node for the same link once a
  // "trusted" candidate's NODE_ADDED arrives a moment later.
  const liveCandidates = useMemo(() => {
    if (!showCandidates) return [];
    const existingUrls = new Set(Array.from(nodes.values()).map((n) => n.url));
    // Skipped-link marks are fine detail: show them only where there is room (pages well apart on
    // screen), or around the page you are looking at.
    const roomy = !view.folded && view.pitchPx >= 2 * MIN_PITCH_PX;
    return candidates.filter(
      (c) => !existingUrls.has(c.url) && nodes.has(c.parent_id) && (roomy || neighborhood?.has(c.parent_id)),
    );
  }, [candidates, nodes, showCandidates, view.folded, view.pitchPx, neighborhood]);

  useEffect(() => {
    const byParent = new Map();
    liveCandidates.forEach((c) => {
      if (!byParent.has(c.parent_id)) byParent.set(c.parent_id, []);
      byParent.get(c.parent_id).push(c);
    });
    ghostsByParentRef.current = byParent;
  }, [liveCandidates]);

  // ── Initialize simulation (once) ──────────────────────────────────────────
  useEffect(() => {
    const svg = d3.select(svgRef.current);
    const W = svgRef.current.clientWidth || 800;
    const H = svgRef.current.clientHeight || 500;

    svg.selectAll("*").remove();
    centerRef.current = { ...centerRef.current, x: W / 2, y: H / 2 };

    const container = svg.append("g").attr("class", "container");
    // Skipped-link marks are drawn detail; each page's name carries their counts instead.
    container.append("g").attr("class", "ghosts").attr("aria-hidden", "true");
    container.append("g").attr("class", "nodes");

    // ── Edges live on a canvas under the SVG: thousands of <line>s are the most
    // expensive thing the plate can draw, and a canvas redraws them in one pass.
    let drawQueued = false;
    const redrawEdges = () => {
      drawQueued = false;
      if (!canvasRef.current) return;
      drawEdges(canvasRef.current, {
        links: linksRef.current,
        transform: transformRef.current,
        dim: dimRef.current,
        center: centerRef.current,
      });
    };
    const scheduleDraw = () => {
      if (!drawQueued) {
        drawQueued = true;
        requestAnimationFrame(redrawEdges);
      }
    };
    drawRef.current = scheduleDraw;

    // ── Viewport culling: pages outside the window are not laid out or painted.
    let cullQueued = false;
    const cull = () => {
      cullQueued = false;
      const all = nodeMapRef.current.size;
      const t = transformRef.current;
      const w = svgRef.current?.clientWidth || W,
        h = svgRef.current?.clientHeight || H;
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
    cullRef.current = scheduleCull;

    // The score and label elements on show, so the next pass can hide the ones it drops.
    const shown = new Set();
    let annotateTimer;
    const annotate = () => {
      const el = svgRef.current;
      if (!el) return;
      placeAnnotations({
        nodes: nodeMapRef.current,
        links: linksRef.current,
        transform: transformRef.current,
        center: centerRef.current,
        dim: dimRef.current,
        selectedId: selectedRef.current,
        width: el.clientWidth,
        height: el.clientHeight,
        shown,
      });
    };
    const scheduleAnnotate = (ms = 60) => {
      clearTimeout(annotateTimer);
      annotateTimer = setTimeout(annotate, ms);
    };
    annotateRef.current = scheduleAnnotate;

    const zoom = d3
      .zoom()
      .scaleExtent([ZOOM_MIN, ZOOM_MAX])
      .extent(() => [
        [0, 0],
        [svgRef.current?.clientWidth || W, svgRef.current?.clientHeight || H],
      ])
      .on("start", (e) => {
        if (e.sourceEvent) userZoomed.current = true;
      })
      .on("zoom", (e) => {
        transformRef.current = e.transform;
        container.attr("transform", e.transform);
        setZoomK((prev) => (Math.abs(prev - e.transform.k) / prev > 0.005 ? e.transform.k : prev));
        scheduleDraw();
        scheduleCull();
        scheduleAnnotate();
      });
    svg.call(zoom);
    zoomRef.current = zoom;
    svg.on("click", () => onBackgroundClick && onBackgroundClick());

    // Keep the whole graph in view until the user pans or zooms themselves. It fits to where the pages
    // are going (their goals), not to where they happen to be mid-move.
    const fitToView = () => {
      const pts = [];
      for (const n of nodeMapRef.current.values()) {
        const x = n.gx ?? n.x,
          y = n.gy ?? n.y;
        if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y });
      }
      if (pts.length === 0 || !zoomRef.current) return;
      const w = svgRef.current.clientWidth || W,
        h = svgRef.current.clientHeight || H;
      const { k, tx, ty } = fitTransform(pts, w, h);
      svg.transition().duration(300).call(zoomRef.current.transform, d3.zoomIdentity.translate(tx, ty).scale(k));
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
          const parent = nodeMapRef.current.get(d.parent_id);
          const px = parent?.x ?? 0,
            py = parent?.y ?? 0;
          const siblings = ghostsByParentRef.current.get(d.parent_id) || [d];
          const idx = siblings.findIndex((s) => ghostKey(s) === ghostKey(d));
          const angle = (2 * Math.PI * Math.max(idx, 0)) / Math.max(siblings.length, 1) - Math.PI / 2;
          const r = 24;
          return `translate(${px + r * Math.cos(angle)},${py + r * Math.sin(angle)})`;
        });
      scheduleDraw();
    };
    const finish = () => {
      if (!userZoomed.current) fitToView();
      scheduleCull();
      scheduleAnnotate(0);
    };
    const step = (now) => {
      const p = engine.dur ? Math.min(1, (now - engine.start) / engine.dur) : 1;
      const e = 1 - Math.pow(1 - p, 3);
      for (const n of nodeMapRef.current.values()) {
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
    engineRef.current = {
      // Point every page at its new goal and move there over `dur` ms (0 places them at once).
      retarget(dur) {
        const { x: cx, y: cy } = centerRef.current;
        for (const n of nodeMapRef.current.values()) {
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
        if (!userZoomed.current) fitToView();
        if (!engine.raf) engine.raf = requestAnimationFrame(step);
      },
      paint,
      // Zoom utility: step in or out about the middle of the view, fit the whole plate, or centre on a page.
      zoomBy(factor) {
        const el = svgRef.current;
        userZoomed.current = true;
        svg
          .transition()
          .duration(180)
          .call(zoomRef.current.scaleBy, factor, [el.clientWidth / 2, el.clientHeight / 2]);
      },
      fit() {
        userZoomed.current = false;
        fitToView();
      },
      focusOn(id) {
        const n = nodeMapRef.current.get(id);
        const el = svgRef.current;
        if (!n || !Number.isFinite(n.x)) return;
        const k = Math.min(ZOOM_MAX, Math.max(transformRef.current.k, 1));
        userZoomed.current = true;
        svg
          .transition()
          .duration(300)
          .call(
            zoomRef.current.transform,
            d3.zoomIdentity.translate(el.clientWidth / 2 - k * n.x, el.clientHeight / 2 - k * n.y).scale(k),
          );
      },
      stop() {
        if (engine.raf) cancelAnimationFrame(engine.raf);
        engine.raf = 0;
      },
    };

    // Docking the annotation panel narrows the canvas: keep the graph centred in what is left.
    let resizeTimer;
    const ro =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
              if (!userZoomed.current) fitToView();
              scheduleDraw();
              scheduleAnnotate();
            }, 120);
          });
    ro?.observe(svgRef.current);
    cleanupRef.current = () => {
      ro?.disconnect();
      clearTimeout(resizeTimer);
      clearTimeout(annotateTimer);
      engineRef.current?.stop();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      cleanupRef.current?.();
    },
    [],
  );

  // ── Sync node/edge data ────────────────────────────────────────────────────
  useEffect(() => {
    if (!engineRef.current || !svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const container = svg.select(".container");

    // Scrubbing the replay (or folding) removes nodes from the view: drop them from the
    // simulation too, or they linger on the plate, unconnected, as scattered strays.
    for (const id of Array.from(nodeMapRef.current.keys())) {
      if (!vNodes.has(id)) nodeMapRef.current.delete(id);
    }
    Array.from(vNodes.values()).forEach((n) => {
      const known = nodeMapRef.current.get(n.node_id);
      if (known) {
        Object.assign(known, n);
        return;
      }
      // A new page appears beside the page it was found on, so the graph grows outward
      // from its parent instead of flying in from the corner of the canvas.
      const parent = n.parent_id ? nodeMapRef.current.get(n.parent_id) : null;
      const seeded =
        parent && Number.isFinite(parent.x)
          ? { x: parent.x + (Math.random() - 0.5) * 30, y: parent.y + (Math.random() - 0.5) * 30 }
          : {};
      nodeMapRef.current.set(n.node_id, { id: n.node_id, ...n, ...seeded });
    });
    const d3Nodes = Array.from(nodeMapRef.current.values());
    const box = svgRef.current;
    const aspect = aspectOf(box.clientWidth, box.clientHeight);
    const targets = radialTreeTargets(vNodes, aspect);
    centerRef.current = { ...centerRef.current, aspect };
    const depths = depthsOf(vNodes);
    d3Nodes.forEach((n) => {
      const t = targets.get(n.id);
      if (t) {
        n.tx = t.x;
        n.ty = t.y;
      }
      n.imp = n.isAggregate ? AGGREGATE_IMPORTANCE : importanceOf(n, depths.get(n.id) ?? 0, maxPriority);
      n.__rel = n.isAggregate ? null : relevanceOf(n, maxPriority);
    });

    const d3Links = [];
    for (const e of vEdges) {
      const [src, tgt] = e.split("→");
      const source = nodeMapRef.current.get(src),
        target = nodeMapRef.current.get(tgt);
      if (source && target) d3Links.push({ source, target, id: e });
    }
    linksRef.current = d3Links;

    // Nobody can follow hundreds of pages moving at once, and each frame costs thousands of DOM writes:
    // past what the eye can track, place pages directly. Otherwise they glide to their new places.
    engineRef.current.retarget(animate ? 450 : 0);

    const baseId = (id) => (String(id).startsWith("agg:") ? String(id).slice(4) : id);
    // Focus: what the selection does not touch recedes.
    const dimmed = (id) => {
      if (neighborhood) return !neighborhood.has(baseId(id)) ? (animate ? 0.12 : 0.03) : 1;
      return 1;
    };
    dimRef.current = dimmed;
    const matchesSearch = (d) => !searchLower || (d.url || "").toLowerCase().includes(searchLower);

    // ── Candidate ghosts ────────────────────────────────────
    const ghostSel = container.select(".ghosts").selectAll("g.ghost-group").data(liveCandidates, ghostKey);

    const ghostEnter = ghostSel.enter().append("g").attr("class", "ghost-group").style("cursor", "default");

    // Dropped = hollow dashed square; trusted (no LLM) = filled diamond.
    ghostEnter
      .append("path")
      .attr("d", (d) =>
        d3
          .symbol()
          .type(d.decision === "dropped" ? d3.symbolSquare : d3.symbolDiamond)
          .size(0)(),
      )
      .attr("fill", (d) => (d.decision === "dropped" ? theme.colors.background.primary : theme.colors.state.TRUSTED))
      .attr("stroke", (d) => theme.colors.state.label[d.decision === "dropped" ? "DROPPED" : "TRUSTED"])
      .attr("stroke-width", 1)
      .attr("stroke-dasharray", (d) => (d.decision === "dropped" ? "2 1.5" : null))
      .attr("opacity", 0)
      .transition()
      .duration(300)
      .attr("d", (d) =>
        d3
          .symbol()
          .type(d.decision === "dropped" ? d3.symbolSquare : d3.symbolDiamond)
          .size(d.decision === "dropped" ? 34 : 46)(),
      )
      .attr("opacity", 1);

    ghostEnter
      .append("title")
      .text(
        (d) =>
          `${d.decision === "dropped" ? "Skipped: judged off-topic" : "Followed on NLP alone, no LLM call"} (NLP score ${formatDecimal(d.nlp_score ?? 0, 2)})\n${d.url}`,
      );

    ghostSel.exit().select("path").transition().duration(200).attr("opacity", 0);
    ghostSel.exit().transition().delay(200).remove();

    // ── Nodes ─────────────────────────────────────────────
    const nodeSel = container
      .select(".nodes")
      .selectAll("g.node-group")
      .data(d3Nodes, (d) => d.id);

    const radius = radiusOf;
    const relOf = (d) => (d.isAggregate ? null : relevanceOf(d, maxPriority));
    const activate = (d) => {
      if (d.isAggregate) {
        setExpanded((prev) => {
          const next = new Set(prev);
          next.add(d.parent_id);
          return next;
        });
      } else if (onNodeClick) {
        onNodeClick({ node_id: d.node_id ?? d.id, ...d });
      }
    };

    const nodeEnter = nodeSel
      .enter()
      .append("g")
      .attr("class", "node-group")
      .style("cursor", "pointer")
      .call(
        d3
          .drag()
          .clickDistance(4) // a click is not a drag: do not reheat the layout for it
          .on("start", (e, d) => {
            d.dragging = true;
          })
          .on("drag", (e, d) => {
            d.x = e.x;
            d.y = e.y;
            engineRef.current.paint();
          })
          // Let go and the page returns to its place in the tree.
          .on("end", (e, d) => {
            d.dragging = false;
            engineRef.current.retarget(250);
          }),
      )
      .attr("role", "button")
      .on("keydown", (event, d) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate(d);
        } else keyNavRef.current(event, d);
      })
      .on("focus", (event, d) => {
        roverRef.current = d.id;
      })
      .on("click", (event, d) => {
        event.stopPropagation();
        roverRef.current = d.id;
        activate(d);
      });

    // Relevance ring: the one place vermilion appears. Thicker and denser
    // = the crawler judged this link more promising.
    nodeEnter.append("circle").attr("class", "relevance-ring").attr("fill", "none");

    nodeEnter
      .append("circle")
      .attr("class", "body")
      .attr("r", 0)
      .transition()
      .duration(animate ? 500 : 0)
      .attr("r", radius);

    nodeEnter
      .append("circle")
      .attr("class", "selection-ring")
      .attr("r", 0)
      .attr("fill", "none")
      .attr("stroke", theme.colors.text.primary)
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "3 2")
      .attr("opacity", 0);

    nodeEnter
      .append("text")
      .attr("class", "label")
      .attr("text-anchor", "middle")
      .attr("font-size", 12)
      .attr("font-family", theme.typography.fontMono)
      .attr("fill", theme.colors.nodeText)
      .attr("stroke", theme.colors.background.primary)
      .attr("stroke-width", 3)
      .attr("paint-order", "stroke")
      .attr("pointer-events", "none")
      .style("display", "none");

    nodeEnter
      .append("line")
      .attr("class", "leader")
      .attr("stroke", REL.mark)
      .attr("stroke-width", 1)
      .attr("pointer-events", "none")
      .style("display", "none");

    nodeEnter
      .append("text")
      .attr("class", "score")
      .attr("text-anchor", "start")
      .attr("font-size", 12)
      .attr("font-weight", 600)
      .attr("font-family", theme.typography.fontData)
      .attr("fill", REL.mark)
      .attr("pointer-events", "none")
      .style("display", "none");

    const nodeAll = nodeEnter.merge(nodeSel);
    const vis = (d) => (matchesSearch(d) ? dimmed(d.node_id ?? d.id) : 0.1);

    // Ring weight, like every rule, is in screen pixels (see global.css): it does not thin out as the plate zooms out.
    nodeAll
      .select("circle.relevance-ring")
      .attr("r", (d) => radius(d) + 3.5)
      .attr("stroke", REL.mark)
      .attr("stroke-width", (d) => {
        const r = relOf(d);
        return r == null ? 0 : 0.75 + r * 3.25;
      })
      .attr("stroke-opacity", (d) => {
        const r = relOf(d);
        return r == null ? 0 : 0.35 + r * 0.65;
      })
      .attr("opacity", vis);

    nodeAll
      .select("circle.body")
      .attr("r", radius)
      .attr("fill", (d) => fillFor(d))
      .attr("stroke", (d) =>
        d.isAggregate ? theme.colors.text.secondary : theme.colors.state.label[d.state] || theme.colors.text.secondary,
      )
      .attr("stroke-width", (d) => (d.state === "EXPANDED" ? 2 : 1))
      .attr("stroke-dasharray", (d) => (d.isAggregate ? "3 2" : null))
      .attr("opacity", vis);

    nodeAll
      .select(".selection-ring")
      .attr("r", (d) => radius(d) + 9)
      .attr("opacity", (d) => ((d.node_id ?? d.id) === selectedNodeId ? 1 : 0));

    // What a page says when focused: where it points, how far it got, how promising it looked.
    const childCount = new Map();
    for (const n of nodeMapRef.current.values())
      if (n.parent_id) childCount.set(n.parent_id, (childCount.get(n.parent_id) ?? 0) + 1);
    const spoken = (d) => {
      if (d.isAggregate) return `Show ${d.count} more pages`;
      const url = d.url || d.node_id || d.id;
      const parts = [safeDecode(url)];
      parts.push(d.depth === 0 || !d.parent_id ? "seed page" : `depth ${d.depth ?? "unknown"}`);
      if (STATE_WORD[d.state]) parts.push(STATE_WORD[d.state]);
      const rel = relOf(d);
      if (rel != null) parts.push(`relevance ${Math.round(rel * 100)} of 100`);
      const kids = childCount.get(d.id) ?? 0;
      if (kids) parts.push(`${kids} ${kids === 1 ? "child page" : "child pages"}`);
      const g = ghostCounts.get(d.id);
      if (g?.dropped) parts.push(`${g.dropped} ${g.dropped === 1 ? "link" : "links"} skipped`);
      if (g?.trusted) parts.push(`${g.trusted} followed without the LLM`);
      if (searchLower && !matchesSearch(d)) parts.push("does not match the search");
      return parts.join(", ");
    };
    // One tab stop for the whole plate: the selected page, else the one last focused, else the seed.
    const ids = new Set(d3Nodes.map((n) => n.id));
    if (!ids.has(roverRef.current)) roverRef.current = null;
    if (selectedNodeId && ids.has(selectedNodeId)) roverRef.current = selectedNodeId;
    if (!roverRef.current)
      roverRef.current = (d3Nodes.find((n) => !n.parent_id || n.depth === 0) ?? d3Nodes[0])?.id ?? null;
    nodeAll
      .attr("data-node-id", (d) => d.id)
      .attr("tabindex", (d) => (d.id === roverRef.current ? 0 : -1))
      .attr("aria-label", spoken)
      .attr("aria-current", (d) => ((d.node_id ?? d.id) === selectedNodeId ? "true" : null));

    // Handles for the annotation pass, and the page's visibility for it.
    nodeAll.each(function (d) {
      d.__t = {
        label: this.querySelector("text.label"),
        score: this.querySelector("text.score"),
        leader: this.querySelector("line.leader"),
      };
      d.__vis = vis(d);
      d.__t.label.setAttribute("opacity", d.__vis);
      d.__t.score.setAttribute("opacity", d.__vis);
    });

    nodeSel.exit().remove();
    drawRef.current();
    cullRef.current();
    annotateRef.current(120);
  }, [
    vNodes,
    vEdges,
    liveCandidates,
    onNodeClick,
    selectedNodeId,
    maxPriority,
    neighborhood,
    searchLower,
    animate,
    ghostCounts,
  ]);

  // Arrow keys walk the tree from the focused page. Siblings are ordered around the plate.
  keyNavRef.current = (event, d) => {
    const map = nodeMapRef.current;
    const angle = (n) => Math.atan2(n.ty ?? 0, n.tx ?? 0);
    const kids = (id) => [...map.values()].filter((n) => n.parent_id === id).sort((a, b) => angle(a) - angle(b));
    let next = null;
    if (event.key === "ArrowUp") next = d.parent_id ? map.get(d.parent_id) : null;
    else if (event.key === "ArrowDown") next = kids(d.id)[0] ?? null;
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const sibs = d.parent_id ? kids(d.parent_id) : [...map.values()].filter((n) => !n.parent_id);
      const i = sibs.findIndex((n) => n.id === d.id);
      if (sibs.length > 1) next = sibs[(i + (event.key === "ArrowRight" ? 1 : -1) + sibs.length) % sibs.length];
    } else if (event.key === "Home") next = [...map.values()].find((n) => !n.parent_id) ?? null;
    else return;
    event.preventDefault();
    if (!next) return;
    focusNode(next.id);
  };

  // Move the tab stop to a page and focus it, panning it into view if it is off screen.
  function focusNode(id) {
    const svg = svgRef.current;
    const el = svg?.querySelector(`g.node-group[data-node-id="${CSS.escape(String(id))}"]`);
    if (!el) return;
    svg.querySelectorAll('g.node-group[tabindex="0"]').forEach((g) => g.setAttribute("tabindex", "-1"));
    el.setAttribute("tabindex", "0");
    roverRef.current = id;
    const n = nodeMapRef.current.get(id);
    const t = transformRef.current;
    if (n && Number.isFinite(n.x)) {
      const X = n.x * t.k + t.x,
        Y = n.y * t.k + t.y;
      if (X < 24 || Y < 24 || X > svg.clientWidth - 24 || Y > svg.clientHeight - 24) engineRef.current?.focusOn(id);
    }
    if (el.style.display === "none") el.style.display = null;
    el.focus();
  }

  // Keyboard: + and - step, 0 fits the plate, F centres on the selection. Only while focus is in
  // the graph (a single-key shortcut must not fire from anywhere on the page), never while typing.
  // The listener sits on the wrapper because the keys come from the toolbar, the zoom buttons and
  // the nodes the d3 engine draws; the wrapper itself is not a control.
  useEffect(() => {
    const wrap = graphWrapRef.current;
    if (!wrap) return undefined;
    const onGraphKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable))
        return;
      const eng = engineRef.current;
      if (!eng) return;
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        eng.zoomBy(ZOOM_STEP);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        eng.zoomBy(1 / ZOOM_STEP);
      } else if (e.key === "0") {
        e.preventDefault();
        eng.fit();
      } else if ((e.key === "f" || e.key === "F") && selectedRef.current) {
        e.preventDefault();
        eng.focusOn(selectedRef.current);
      }
    };
    wrap.addEventListener("keydown", onGraphKey);
    return () => wrap.removeEventListener("keydown", onGraphKey);
  }, []);

  const fold = auto.folded
    ? {
        folded: folding,
        shown: dNodes.size - auto.hidden,
        total: dNodes.size,
        onToggle: () => {
          userZoomed.current = false;
          setShowAll((v) => !v);
          setExpanded(new Set());
        },
      }
    : null;

  return (
    <div ref={graphWrapRef} style={styles.graphWrap}>
      {heading && <h1 className="sr-only">{heading}</h1>}
      {/* The toolbar comes first in the tab order, as it reads on screen: find, then the plate. */}
      {nodes.size > 0 && (
        <GraphControls
          showCandidates={showCandidates}
          onToggleCandidates={setShowCandidates}
          candidateCount={liveCandidates.length}
          search={search}
          onSearch={setSearch}
          fold={fold}
          matches={matchCount}
          annotation={selectedNodeId && annotationId ? annotationId : null}
        />
      )}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
      />
      <svg
        ref={svgRef}
        style={{ ...styles.graphSvg, position: "relative" }}
        role="group"
        aria-roledescription="crawl graph"
        aria-label={`${formatCount(nodes.size)} ${nodes.size === 1 ? "page" : "pages"}. Arrow keys move between linked pages, Enter selects, plus and minus zoom.`}
      />
      {nodes.size > 0 && <Legend />}
      {nodes.size > 0 && (
        <ZoomControls
          k={zoomK}
          canFocus={!!selectedNodeId}
          onIn={() => engineRef.current?.zoomBy(ZOOM_STEP)}
          onOut={() => engineRef.current?.zoomBy(1 / ZOOM_STEP)}
          onFit={() => engineRef.current?.fit()}
          onFocus={() => selectedNodeId && engineRef.current?.focusOn(selectedNodeId)}
        />
      )}
      {replayIndex !== null && replayIndex !== undefined && (
        <div style={styles.replayBadge}>Replaying · event {replayIndex + 1}</div>
      )}
    </div>
  );
}
