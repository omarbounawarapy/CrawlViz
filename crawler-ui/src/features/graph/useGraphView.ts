import { useDeferredValue, useEffect, useMemo, useState, type RefObject } from "react";
import type { CandidateRecord } from "../../../../docs/crawl_messages";
import { chooseView } from "./foldView";
import type { GraphEdges, GraphNodes } from "./graphTypes";
import { aspectOf, MIN_PITCH_PX } from "./layout";
import { countLinks, countMatches, highestPriority, linksToMark, neighbourhoodOf } from "./viewFacts";

interface Size {
  w: number;
  h: number;
}

/** Until the plate has been measured. */
const FIRST_SIZE: Size = { w: 1200, h: 600 };

/** Marks for skipped links are fine detail: they need pages this many times the least distance apart. */
const ROOM_FOR_MARKS = 2;

function useElementSize(ref: RefObject<Element | null>): Size {
  const [size, setSize] = useState(FIRST_SIZE);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = element;
      if (w && h) setSize((known) => (known.w === w && known.h === h ? known : { w, h }));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref]);
  return size;
}

export interface GraphViewInput {
  svgRef: RefObject<SVGSVGElement | null>;
  nodes: GraphNodes;
  edges: GraphEdges;
  candidates: readonly CandidateRecord[];
  selectedNodeId: string | null;
  search: string;
  showCandidates: boolean;
  /** Draws every page, however small. */
  showAll: boolean;
  /** Pages whose folded children were opened. */
  expanded: ReadonlySet<string>;
}

/** Works out what the plate draws: which pages and links, which skipped links, and what the selection touches. */
export default function useGraphView({ svgRef, nodes, edges, candidates, ...choice }: GraphViewInput) {
  const { selectedNodeId, search, showCandidates, showAll, expanded } = choice;
  // The window decides how much of a big crawl can be legible, so the view needs its size.
  const size = useElementSize(svgRef);
  const searchLower = search.trim().toLowerCase();
  const maxPriority = useMemo(() => highestPriority(nodes), [nodes]);
  const neighborhood = useMemo(() => neighbourhoodOf(selectedNodeId, nodes), [selectedNodeId, nodes]);
  const matchCount = useMemo(() => countMatches(nodes, searchLower), [nodes, searchLower]);
  const ghostCounts = useMemo(() => countLinks(candidates), [candidates]);

  // The whole crawl if it stays legible at the zoom that fits it on screen; otherwise the pinned
  // pages plus as many of the most important others as still leave it legible. The heavy part runs
  // at lower priority, so streaming stays responsive.
  const allNodes = useDeferredValue(nodes);
  const allEdges = useDeferredValue(edges);
  const auto = useMemo(
    () =>
      chooseView(allNodes, allEdges, {
        showAll: false,
        expanded,
        selectedId: selectedNodeId,
        neighborhood,
        search: searchLower,
        maxPriority,
        viewport: size,
        aspect: aspectOf(size.w, size.h),
      }),
    [allNodes, allEdges, expanded, selectedNodeId, neighborhood, searchLower, maxPriority, size],
  );

  const hasRoom = !showAll && !auto.folded && auto.pitchPx >= ROOM_FOR_MARKS * MIN_PITCH_PX;
  const liveCandidates = useMemo(
    () => (showCandidates ? linksToMark(candidates, nodes, (page) => hasRoom || Boolean(neighborhood?.has(page))) : []),
    [candidates, nodes, showCandidates, hasRoom, neighborhood],
  );

  return {
    vNodes: showAll ? allNodes : auto.nodes,
    vEdges: showAll ? allEdges : auto.edges,
    liveCandidates,
    ghostCounts,
    neighborhood,
    maxPriority,
    searchLower,
    matchCount,
    /** How the crawl is folded, or null when all of it fits. */
    fold: auto.folded ? { folded: !showAll, shown: allNodes.size - auto.hidden, total: allNodes.size } : null,
  };
}

export type GraphViewState = ReturnType<typeof useGraphView>;
