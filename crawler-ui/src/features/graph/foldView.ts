// Which pages the graph plate draws when a crawl is too big to show whole. No DOM: testable on its own.
import { SCORE_POINTS } from "./graphConstants";
import type { GraphEdges, GraphNode, GraphNodes } from "./graphTypes";
import { DEFAULT_ASPECT, MIN_PITCH_PX, PITCH_PX, fitTransform, radialTreeTargets } from "./layout";
import { graphMessages } from "./messages";

type ParentOf = (id: string) => string | null;

/** The page a page was found on, or null for a seed, an orphan and a page that names itself. */
const parentsIn =
  (nodes: GraphNodes): ParentOf =>
  (id) => {
    const parent = nodes.get(id)?.parent_id;
    return parent && parent !== id && nodes.has(parent) ? parent : null;
  };

// One number for "how much does this page matter": the crawler's rating, how far it got, how
// close to the seed it is. Pages the viewer has pointed at are pinned above everything.
const STAGE_WEIGHT: Readonly<Record<string, number>> = {
  EXPANDED: 1,
  SCORED: 0.6,
  FILTERED: 0.4,
  FETCHED: 0.25,
  CREATED: 0.1,
};
export function importanceOf(
  node: Pick<GraphNode, "state" | "llm_score" | "priority">,
  depth: number,
  maxPriority: number,
): number {
  const rel = relevanceOf(node, maxPriority) ?? 0.15;
  return 0.55 * rel + 0.2 * (STAGE_WEIGHT[node.state ?? "CREATED"] ?? 0.1) + 0.25 / (1 + depth);
}

// Fold a crawl down to `keep` (a set of page ids): kept pages stay, every other page is counted
// into one "+N pages" node under its nearest kept ancestor.
export function foldTo(nodes: GraphNodes, edges: GraphEdges, keep: ReadonlySet<string>): DrawnGraph {
  const parentOf = parentsIn(nodes);
  const hiddenUnder = new Map<string, number>();
  let hidden = 0;
  for (const n of nodes.values()) {
    if (keep.has(n.node_id)) continue;
    hidden += 1;
    let cur = parentOf(n.node_id);
    while (cur != null && !keep.has(cur)) cur = parentOf(cur);
    if (cur != null) hiddenUnder.set(cur, (hiddenUnder.get(cur) ?? 0) + 1);
  }
  const vNodes = new Map<string, GraphNode>();
  for (const n of nodes.values()) if (keep.has(n.node_id)) vNodes.set(n.node_id, n);
  const vEdges = new Set<string>();
  for (const e of edges) {
    const [src, tgt] = e.split("→");
    if (src && tgt && keep.has(src) && keep.has(tgt)) vEdges.add(e);
  }
  for (const [parent, count] of hiddenUnder) {
    const id = `agg:${parent}`;
    vNodes.set(id, {
      node_id: id,
      parent_id: parent,
      state: "AGGREGATE",
      isAggregate: true,
      count,
      url: graphMessages.foldedPages(count),
    });
    vEdges.add(`${parent}→${id}`);
  }
  return { nodes: vNodes, edges: vEdges, hidden };
}

// Ends the walk when pages name each other as parents in a circle.
const MAX_CHAIN = 10000;

// Distance from the seed for every page, by walking parent links (cycle- and orphan-safe).
export function depthsOf(nodes: GraphNodes): Map<string, number> {
  const parentOf = parentsIn(nodes);
  const depth = new Map<string, number>();
  for (const start of nodes.keys()) {
    const chain: string[] = [];
    let cur: string | null = start;
    while (cur != null && !depth.has(cur) && chain.length < MAX_CHAIN) {
      chain.push(cur);
      cur = parentOf(cur);
    }
    let d = cur == null ? -1 : (depth.get(cur) ?? -1);
    for (const id of chain.reverse()) depth.set(id, ++d);
  }
  return depth;
}

export interface DrawnGraph {
  nodes: GraphNodes;
  edges: GraphEdges;
  /** Pages folded away. */
  hidden: number;
}

export interface GraphChoice extends DrawnGraph {
  folded: boolean;
  /** How far apart neighbouring pages sit on screen, in pixels. */
  pitchPx: number;
}

export interface ViewOptions {
  showAll: boolean;
  /** Pages whose folded children the viewer opened. */
  expanded: ReadonlySet<string>;
  selectedId: string | null;
  /** The selected page with its path to the seed and its children. */
  neighborhood: ReadonlySet<string> | null;
  /** The search text in lower case; empty for none. */
  search: string;
  maxPriority: number;
  viewport: { w: number; h: number };
  aspect?: number;
}

/**
 * Choose what to draw. If the whole crawl is legible at the zoom that fits it on screen, draw
 * all of it. If not, keep the pages the viewer pinned (selection, its neighbourhood, search hits,
 * branches they opened, the seeds) plus as many of the most important others as still leave the
 * plate legible, found by bisection. Kept pages keep their path to the seed.
 */
export function chooseView(
  nodes: GraphNodes,
  edges: GraphEdges,
  { showAll, expanded, selectedId, neighborhood, search, maxPriority, viewport, aspect = DEFAULT_ASPECT }: ViewOptions,
): GraphChoice {
  const pitchOf = (view: DrawnGraph) => {
    const t = radialTreeTargets(view.nodes, aspect);
    return fitTransform(Array.from(t.values()), viewport.w, viewport.h).k * PITCH_PX;
  };
  const whole = { nodes, edges, hidden: 0, folded: false };
  if (showAll || nodes.size < 2) return { ...whole, pitchPx: pitchOf(whole) };

  const parentOf = parentsIn(nodes);
  const depth = depthsOf(nodes);

  const legible = (view: DrawnGraph) => pitchOf(view) >= MIN_PITCH_PX;
  if (legible(whole)) return { ...whole, pitchPx: pitchOf(whole) };

  const pinned = new Set<string>();
  const ranked: [importance: number, id: string][] = [];
  for (const n of nodes.values()) {
    const id = n.node_id;
    const d = depth.get(id) ?? 0;
    if (
      d === 0 ||
      id === selectedId ||
      neighborhood?.has(id) ||
      (n.parent_id && expanded.has(n.parent_id)) ||
      (search && (n.url ?? "").toLowerCase().includes(search))
    )
      pinned.add(id);
    else ranked.push([importanceOf(n, d, maxPriority), id]);
  }
  ranked.sort((a, b) => b[0] - a[0]);

  const viewWith = (m: number) => {
    const keep = new Set(pinned);
    for (const [, id] of ranked.slice(0, m)) keep.add(id);
    for (const id of Array.from(keep)) {
      // a kept page keeps its path to the seed
      let cur = parentOf(id);
      while (cur != null && !keep.has(cur)) {
        keep.add(cur);
        cur = parentOf(cur);
      }
    }
    return { ...foldTo(nodes, edges, keep), folded: true };
  };

  // Largest m that is still legible. Legibility only gets worse as m grows, so bisect.
  let lo = 0,
    hi = ranked.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (legible(viewWith(mid))) lo = mid;
    else hi = mid - 1;
  }
  const chosen = viewWith(lo);
  return { ...chosen, pitchPx: pitchOf(chosen) };
}

// Relevance in [0,1], or null when the crawler has not judged the node.
// Prefers the LLM score (0-100), falls back to priority scaled by the
// highest priority seen so far.
export function relevanceOf(d: Pick<GraphNode, "llm_score" | "priority">, maxPriority: number): number | null {
  if (typeof d.llm_score === "number") return Math.max(0, Math.min(1, d.llm_score / SCORE_POINTS));
  if (typeof d.priority === "number" && maxPriority > 0) return Math.max(0, Math.min(1, d.priority / maxPriority));
  return null;
}
