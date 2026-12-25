/** What the graph draws: the crawl's pages, and the nodes that stand for pages it folds away. */

import type { CandidateRecord } from "../../../../docs/crawl_messages";

/** A page of the crawl, as far as the graph reads it. */
export interface GraphPage {
  node_id: string;
  parent_id?: string | null;
  url?: string;
  state?: string;
  depth?: number;
  priority?: number | null;
  llm_score?: number | null;
}

/** A "+N pages" node: `count` pages folded away under `parent_id`. */
export interface FoldedPages extends GraphPage {
  isAggregate: true;
  count: number;
}

export type GraphNode = (GraphPage & { isAggregate?: false }) | FoldedPages;

export type GraphNodes = ReadonlyMap<string, GraphNode>;

/** Links as the crawl state holds them: "parent→child". */
export type GraphEdges = ReadonlySet<string>;

/** A page with its place in the plate's tree. `tx`, `ty` are where the layout wants it. */
export type PlacedNode = GraphNode & { id: string; tx?: number; ty?: number };

export interface Point {
  x: number;
  y: number;
}

export interface GraphViewProps {
  nodes: GraphNodes;
  edges: GraphEdges;
  /** Links that were found and not followed, drawn beside the page they are on. */
  candidates?: readonly CandidateRecord[];
  /** The event a replay stands at; null while the crawl is live. */
  replayIndex?: number | null;
  onNodeClick: (node: GraphNode) => void;
  onSkippedClick?: (link: CandidateRecord) => void;
  onBackgroundClick: () => void;
  selectedNodeId: string | null;
  heading?: string;
  annotationId?: string;
}
