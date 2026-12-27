import type { FrozenGraph } from "./replies";

/** What the graph view reads of a page, and what the panel under it says. */
export interface FrozenNode {
  node_id: string;
  parent_id: string | null;
  url: string;
  title: string;
  state: "SCORED";
  /** The judge's label on the ring's 0 to 100 scale. */
  llm_score: number;
  priority: number;
  label: number;
  depth: number;
}

const SCORE_PER_LABEL = 50;

/**
 * The frozen graph as the state of a crawl, so the crawl's own renderer draws it.
 *
 * That view draws a tree, so the graph is shown as its breadth-first spanning tree. The
 * judge's label rides the "how promising" ring; every page counts as scored.
 */
export function crawlStateOf(graph: FrozenGraph): { nodes: Map<string, FrozenNode>; edges: Set<string> } {
  const nodes = new Map<string, FrozenNode>();
  const edges = new Set<string>();
  for (const { id, parent, title, label, depth } of graph.nodes) {
    nodes.set(id, {
      node_id: id,
      parent_id: parent,
      url: title,
      title,
      state: "SCORED",
      llm_score: label * SCORE_PER_LABEL,
      priority: label,
      label,
      depth,
    });
    if (parent !== null) edges.add(`${parent}→${id}`);
  }
  return { nodes, edges };
}
