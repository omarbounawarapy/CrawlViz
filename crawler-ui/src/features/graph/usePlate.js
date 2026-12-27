import { useEffect, useRef, useState } from "react";
import { watchTheme } from "../../shared/theme";
import { MAX_ANIMATED } from "./graphConstants";
import { drawGhosts } from "./drawGhosts";
import { drawPages } from "./drawPages";
import { pageForKey } from "./graphKeys";
import { layoutPages } from "./layoutPages";
import { createPlate } from "./plate";
import { matchesSearch as holdsSearch } from "./viewFacts";

// A zoom level is worth a render only once it has moved by this share.
const ZOOM_READOUT_STEP = 0.005;
const GLIDE_MS = 450;
const ANNOTATE_AFTER_MS = 120;

function groupByParent(candidates) {
  const byParent = new Map();
  for (const c of candidates) {
    if (!byParent.has(c.parent_id)) byParent.set(c.parent_id, []);
    byParent.get(c.parent_id).push(c);
  }
  return byParent;
}

/** How strongly each page shows: what the selection does not touch, or the search does not match, recedes. */
function emphasis({ neighborhood, searchLower }, animate) {
  const baseId = (id) => (String(id).startsWith("agg:") ? String(id).slice(4) : id);
  const faded = animate ? 0.12 : 0.03;
  const dim = (id) => (neighborhood && !neighborhood.has(baseId(id)) ? faded : 1);
  const matchesSearch = (d) => holdsSearch(d, searchLower);
  const vis = (d) => (matchesSearch(d) ? dim(d.node_id ?? d.id) : 0.1);
  return { dim, matchesSearch, vis };
}

/**
 * Runs the d3 plate for as long as the graph is mounted, and redraws it when the view changes.
 *
 * @param {Pick<import("./graphTypes").GraphViewProps, "selectedNodeId" | "onNodeClick" | "onSkippedClick" | "onBackgroundClick"> & {
 *   svgRef: import("react").RefObject<SVGSVGElement | null>,
 *   canvasRef: import("react").RefObject<HTMLCanvasElement | null>,
 *   view: import("./useGraphView").GraphViewState,
 *   onUnfold: (page: string) => void,
 * }} options
 * @returns {{ plateRef: import("react").RefObject<import("./graphTypes").GraphPlate | null>, zoomK: number }}
 */
export default function usePlate({
  svgRef,
  canvasRef,
  view,
  selectedNodeId,
  onNodeClick,
  onSkippedClick,
  onBackgroundClick,
  onUnfold,
}) {
  const plateRef = useRef(null);
  const [zoomK, setZoomK] = useState(1);

  useEffect(() => {
    const plate = createPlate({
      svgEl: svgRef.current,
      canvasEl: canvasRef.current,
      onZoom: (k) => setZoomK((prev) => (Math.abs(prev - k) / prev > ZOOM_READOUT_STEP ? k : prev)),
      onBackgroundClick,
    });
    plateRef.current = plate;
    // The pages follow the theme through CSS; the links are painted on a canvas, so repaint them.
    const stopWatching = watchTheme(() => plate.redraw());
    return () => {
      stopWatching();
      plate.destroy();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { vNodes, vEdges, liveCandidates, ghostCounts, neighborhood, maxPriority, searchLower } = view;
  useEffect(() => {
    const plate = plateRef.current;
    if (!plate) return;
    const animate = vNodes.size <= MAX_ANIMATED;
    const { dim, matchesSearch, vis } = emphasis({ neighborhood, searchLower }, animate);
    plate.selectedId = selectedNodeId;
    plate.ghostsByParent = groupByParent(liveCandidates);
    layoutPages(plate, svgRef.current, { nodes: vNodes, edges: vEdges, maxPriority });
    // Nobody can follow hundreds of pages moving at once, and each frame costs thousands of DOM writes:
    // past what the eye can track, place pages directly. Otherwise they glide to their new places.
    plate.retarget(animate ? GLIDE_MS : 0);
    plate.dim = dim;

    drawGhosts(plate.container, liveCandidates, onSkippedClick);
    drawPages(plate, {
      vis,
      matchesSearch,
      animate,
      maxPriority,
      selectedNodeId,
      ghostCounts,
      onActivate: (d) => {
        if (d.isAggregate) onUnfold(d.parent_id);
        else onNodeClick?.({ node_id: d.node_id ?? d.id, ...d });
      },
      onKey: (event, d) => {
        const next = pageForKey(plate.nodes, event.key, d);
        if (next === undefined) return;
        event.preventDefault();
        if (next) plate.focusPage(next.id);
      },
    });
    plate.redraw();
    plate.cull();
    plate.annotate(ANNOTATE_AFTER_MS);
  }, [
    svgRef,
    vNodes,
    vEdges,
    liveCandidates,
    onNodeClick,
    onSkippedClick,
    onUnfold,
    selectedNodeId,
    maxPriority,
    neighborhood,
    searchLower,
    ghostCounts,
  ]);

  return { plateRef, zoomK };
}
