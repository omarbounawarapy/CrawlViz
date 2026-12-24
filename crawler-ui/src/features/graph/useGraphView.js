import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { chooseView } from "./foldView";
import { MIN_PITCH_PX, aspectOf } from "./layout";

function useElementSize(ref) {
  const [size, setSize] = useState({ w: 1200, h: 600 });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (w && h) setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);

  return size;
}

/** Works out what the plate draws: which pages and links, which skipped links, and what the selection touches. */
export default function useGraphView({
  svgRef,
  nodes,
  edges,
  candidates,
  selectedNodeId,
  search,
  showCandidates,
  showAll,
  expanded,
}) {
  // The viewport decides how much of a big crawl can be legible, so the view needs its size.
  const size = useElementSize(svgRef);

  const maxPriority = useMemo(() => {
    let max = 0;
    for (const n of nodes.values()) if (typeof n.priority === "number" && n.priority > max) max = n.priority;
    return max;
  }, [nodes]);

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

  return {
    vNodes,
    vEdges,
    liveCandidates,
    ghostCounts,
    neighborhood,
    maxPriority,
    searchLower,
    matchCount,
    // How the crawl is folded, or null when all of it fits.
    fold: auto.folded ? { folded: folding, shown: dNodes.size - auto.hidden, total: dNodes.size } : null,
  };
}
