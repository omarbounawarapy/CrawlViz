import { useCallback, useEffect, useRef, useState } from "react";
import { formatCount } from "../../shared/lib";
import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";
import GraphControls from "./GraphControls";
import Legend from "./Legend";
import ZoomControls from "./ZoomControls";
import { ZOOM_STEP } from "./graphConstants";
import { handleZoomKey } from "./graphKeys";
import useGraphView from "./useGraphView";
import usePlate from "./usePlate";

const theme = getTheme();
const styles = createComponentStyles(theme);

/** @type {readonly import("../../../../docs/crawl_messages").CandidateRecord[]} */
const NO_CANDIDATES = [];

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
  candidates = NO_CANDIDATES,
  replayIndex,
  onNodeClick,
  onSkippedClick,
  onBackgroundClick,
  selectedNodeId,
  heading,
  annotationId,
}) {
  const svgRef = useRef(null);
  const canvasRef = useRef(null);
  const graphWrapRef = useRef(null);

  const [showCandidates, setShowCandidates] = useState(true);
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState(() => new Set());

  const view = useGraphView({
    svgRef,
    nodes,
    edges,
    candidates,
    selectedNodeId,
    search,
    showCandidates,
    showAll,
    expanded,
  });
  const onUnfold = useCallback((parentId) => setExpanded((prev) => new Set(prev).add(parentId)), []);
  const { plateRef, zoomK } = usePlate({
    svgRef,
    canvasRef,
    view,
    selectedNodeId,
    onNodeClick,
    onSkippedClick,
    onBackgroundClick,
    onUnfold,
  });

  // Zoom keys work only while focus is in the graph (a single-key shortcut must not fire from
  // anywhere on the page). The listener sits on the wrapper because the keys come from the toolbar,
  // the zoom buttons and the pages d3 draws; the wrapper itself is not a control.
  useEffect(() => {
    const wrap = graphWrapRef.current;
    if (!wrap) return undefined;
    const onGraphKey = (e) => plateRef.current && handleZoomKey(e, plateRef.current);
    wrap.addEventListener("keydown", onGraphKey);
    return () => wrap.removeEventListener("keydown", onGraphKey);
  }, [plateRef]);

  const fold = view.fold && {
    ...view.fold,
    onToggle: () => {
      if (plateRef.current) plateRef.current.userZoomed = false;
      setShowAll((v) => !v);
      setExpanded(new Set());
    },
  };

  return (
    <div ref={graphWrapRef} style={styles.graphWrap}>
      {heading && <h1 className="sr-only">{heading}</h1>}
      {/* The toolbar comes first in the tab order, as it reads on screen: find, then the plate. */}
      {nodes.size > 0 && (
        <GraphControls
          showCandidates={showCandidates}
          onToggleCandidates={setShowCandidates}
          candidateCount={view.liveCandidates.length}
          search={search}
          onSearch={setSearch}
          fold={fold}
          matches={view.matchCount}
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
          onIn={() => plateRef.current?.zoomBy(ZOOM_STEP)}
          onOut={() => plateRef.current?.zoomBy(1 / ZOOM_STEP)}
          onFit={() => plateRef.current?.fit()}
          onFocus={() => selectedNodeId && plateRef.current?.focusOn(selectedNodeId)}
        />
      )}
      {replayIndex !== null && replayIndex !== undefined && (
        <div style={styles.replayBadge}>Replaying · event {replayIndex + 1}</div>
      )}
    </div>
  );
}
