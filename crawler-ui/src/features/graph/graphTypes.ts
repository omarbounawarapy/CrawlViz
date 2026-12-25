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

/** The written parts of a page's mark, which show only where there is room. */
export interface PageMarks {
  label: SVGTextElement;
  score: SVGTextElement;
  leader: SVGLineElement;
}

/** A page as the plate draws it: where it is now, how much it matters and what is written beside it. */
export type DrawnPage = PlacedNode & {
  x?: number;
  y?: number;
  importance?: number;
  /** 0 to 1; null when the crawler did not judge it. */
  relevance?: number | null;
  marks?: PageMarks;
  /** 1 when nothing dims it. */
  strength?: number;
};

/** False until the page has been given its first place. */
export const isPlaced = (page: DrawnPage): page is DrawnPage & Point =>
  Number.isFinite(page.x) && Number.isFinite(page.y);

export interface PlateLink {
  id: string;
  source: DrawnPage;
  target: DrawnPage;
}

/** The middle of the tree, and how far it is stretched sideways. */
export interface PlateCentre extends Point {
  aspect: number;
}

/** What the pages are laid out on. */
export interface PageLayout {
  nodes: Map<string, DrawnPage>;
  links: PlateLink[];
  center: PlateCentre;
}

/** What the buttons and keys ask of the plate. */
export interface GraphPlate {
  /** The viewer chose the zoom, so the plate no longer fits itself to the window. */
  userZoomed: boolean;
  selectedId: string | null;
  zoomBy: (factor: number) => void;
  fit: () => void;
  focusOn: (id: string) => void;
}

/** How many links beside a page were skipped, and how many followed without the LLM. */
export interface LinkCounts {
  dropped: number;
  trusted: number;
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
  /** Names the view for screen readers when the page has no other h1 for it. */
  heading?: string;
  /** The panel that describes the selection; a button jumps to it. */
  annotationId?: string;
}
