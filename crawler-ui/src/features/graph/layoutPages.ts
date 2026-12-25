import { depthsOf, importanceOf, relevanceOf } from "./foldView";
import { AGGREGATE_IMPORTANCE } from "./graphConstants";
import { isPlaced, type DrawnPage, type GraphEdges, type GraphNodes, type PageLayout, type Point } from "./graphTypes";
import { aspectOf, radialTreeTargets } from "./layout";

/** How far from its parent a new page appears, at most. */
const BIRTH_SPREAD = 30;

/**
 * A new page appears beside the page it was found on, so the graph grows outward from its parent
 * instead of flying in from the corner of the canvas.
 */
function birthplace(parent: DrawnPage | undefined): Partial<Point> {
  if (!parent || !isPlaced(parent)) return {};
  const nudge = () => (Math.random() - 0.5) * BIRTH_SPREAD;
  return { x: parent.x + nudge(), y: parent.y + nudge() };
}

/** Pages keep their object, and so their place, for as long as they are drawn. */
function matchPages(drawn: Map<string, DrawnPage>, nodes: GraphNodes): void {
  // Scrubbing the replay (or folding) takes pages out of the view: they have to leave the plate too,
  // or they linger on it, unconnected, as scattered strays.
  for (const id of [...drawn.keys()]) if (!nodes.has(id)) drawn.delete(id);
  for (const node of nodes.values()) {
    const known = drawn.get(node.node_id);
    if (known) Object.assign(known, node);
    else {
      const parent = node.parent_id ? drawn.get(node.parent_id) : undefined;
      drawn.set(node.node_id, { id: node.node_id, ...node, ...birthplace(parent) });
    }
  }
}

function linksBetween(drawn: ReadonlyMap<string, DrawnPage>, edges: GraphEdges): PageLayout["links"] {
  return [...edges].flatMap((id) => {
    const [from = "", to = ""] = id.split("→");
    const source = drawn.get(from);
    const target = drawn.get(to);
    return source && target ? [{ id, source, target }] : [];
  });
}

export interface LayoutInput {
  nodes: GraphNodes;
  edges: GraphEdges;
  maxPriority: number;
}

/** Brings the plate's pages and links in step with the view, and gives each page its place in the tree. */
export function layoutPages(
  plate: PageLayout,
  { clientWidth, clientHeight }: Pick<Element, "clientWidth" | "clientHeight">,
  { nodes, edges, maxPriority }: LayoutInput,
): void {
  matchPages(plate.nodes, nodes);
  const aspect = aspectOf(clientWidth, clientHeight);
  plate.center = { ...plate.center, aspect };
  const targets = radialTreeTargets(nodes, aspect);
  const depths = depthsOf(nodes);
  for (const page of plate.nodes.values()) {
    const target = targets.get(page.id);
    if (target) {
      page.tx = target.x;
      page.ty = target.y;
    }
    page.importance = page.isAggregate
      ? AGGREGATE_IMPORTANCE
      : importanceOf(page, depths.get(page.id) ?? 0, maxPriority);
    page.relevance = page.isAggregate ? null : relevanceOf(page, maxPriority);
  }
  plate.links = linksBetween(plate.nodes, edges);
}
