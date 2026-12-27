import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { CandidateRecord } from "../../../../docs/crawl_messages";
import { ZOOM_STEP } from "./graphConstants";
import GraphControls from "./GraphControls";
import { handleZoomKey } from "./graphKeys";
import type { GraphPlate, GraphViewProps } from "./graphTypes";
import styles from "./GraphView.module.css";
import Legend from "./Legend";
import { graphMessages as copy } from "./messages";
import useGraphView from "./useGraphView";
import usePlate from "./usePlate";
import ZoomControls from "./ZoomControls";

const NO_CANDIDATES: readonly CandidateRecord[] = [];
const NONE_OPEN: ReadonlySet<string> = new Set();

/**
 * Zoom keys work only while focus is in the graph (a single-key shortcut must not fire from anywhere
 * on the page). The listener sits on the wrapper because the keys come from the toolbar, the zoom
 * buttons and the pages d3 draws; the wrapper itself is not a control.
 */
function useZoomKeys(wrapper: RefObject<HTMLElement | null>, plate: RefObject<GraphPlate | null>): void {
  useEffect(() => {
    const element = wrapper.current;
    const onKey = (event: KeyboardEvent) => {
      if (plate.current) handleZoomKey(event, plate.current);
    };
    element?.addEventListener("keydown", onKey);
    return () => {
      element?.removeEventListener("keydown", onKey);
    };
  }, [wrapper, plate]);
}

/** What the viewer chose to see, beside the zoom. */
function useViewChoice() {
  const [showCandidates, setShowCandidates] = useState(true);
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [expanded, setExpanded] = useState(NONE_OPEN);
  const unfold = useCallback((page: string) => {
    setExpanded((open) => new Set(open).add(page));
  }, []);
  const toggleAll = () => {
    setShowAll(!showAll);
    setExpanded(NONE_OPEN);
  };
  return { choice: { showCandidates, search, showAll, expanded }, setShowCandidates, setSearch, unfold, toggleAll };
}

interface PlateZoomProps {
  plate: RefObject<GraphPlate | null>;
  zoom: number;
  selected: string | null;
}

function PlateZoom({ plate, zoom, selected }: PlateZoomProps) {
  return (
    <ZoomControls
      k={zoom}
      canFocus={Boolean(selected)}
      onIn={() => plate.current?.zoomBy(ZOOM_STEP)}
      onOut={() => plate.current?.zoomBy(1 / ZOOM_STEP)}
      onFit={() => plate.current?.fit()}
      onFocus={() => {
        if (selected) plate.current?.focusOn(selected);
      }}
    />
  );
}

/**
 * The crawl plate. For the keyboard it is one tab stop: the focused page holds tabindex 0
 * (roving tabindex), arrow keys walk the tree (Up: parent, Down: first child, Left/Right:
 * siblings, Home: seed), Enter or Space selects. Zoom keys (+, -, 0, F) work only while focus
 * is inside the graph, so they never capture typing elsewhere (WCAG 2.1.4).
 */
export default function GraphView({ candidates = NO_CANDIDATES, replayIndex = null, ...props }: GraphViewProps) {
  const { nodes, edges, selectedNodeId, heading, annotationId } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const { choice, setShowCandidates, setSearch, unfold, toggleAll } = useViewChoice();
  const view = useGraphView({ svgRef, nodes, edges, candidates, selectedNodeId, ...choice });
  const { plateRef, zoomK } = usePlate({ ...props, svgRef, canvasRef, view, onUnfold: unfold });
  useZoomKeys(wrapper, plateRef);

  const onToggle = () => {
    if (plateRef.current) plateRef.current.userZoomed = false;
    toggleAll();
  };
  const hasPages = nodes.size > 0;
  return (
    <div ref={wrapper} className={styles.wrap}>
      {heading ? <h1 className="sr-only">{heading}</h1> : null}
      {/* The toolbar comes first in the tab order, as it reads on screen: find, then the plate. */}
      {hasPages ? (
        <GraphControls
          showCandidates={choice.showCandidates}
          onToggleCandidates={setShowCandidates}
          candidateCount={view.liveCandidates.length}
          search={choice.search}
          onSearch={setSearch}
          fold={view.fold && { ...view.fold, onToggle }}
          matches={view.matchCount}
          annotation={selectedNodeId && annotationId ? annotationId : null}
        />
      ) : null}
      <canvas ref={canvasRef} aria-hidden="true" className={styles.canvas} />
      <svg
        ref={svgRef}
        className={styles.plate}
        role="group"
        aria-roledescription={copy.plateRole}
        aria-label={copy.plate(nodes.size)}
      />
      {hasPages ? (
        <>
          <Legend />
          <PlateZoom plate={plateRef} zoom={zoomK} selected={selectedNodeId} />
        </>
      ) : null}
      {replayIndex === null ? null : <div className={styles.replay}>{copy.replaying(replayIndex + 1)}</div>}
    </div>
  );
}
