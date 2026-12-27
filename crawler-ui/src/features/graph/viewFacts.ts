/** What the graph works out about a crawl before it draws it. */
import type { CandidateRecord } from "../../../../docs/crawl_messages";
import type { GraphNode, GraphNodes, LinkCounts } from "./graphTypes";

/** The highest queue priority, which the others are measured against; 0 when no page has one. */
export function highestPriority(nodes: GraphNodes): number {
  let highest = 0;
  for (const { priority } of nodes.values()) highest = Math.max(highest, priority ?? 0);
  return highest;
}

/** A page with its path to the seed page and its children: what a selection keeps in full strength. */
export function neighbourhoodOf(id: string | null, nodes: GraphNodes): ReadonlySet<string> | null {
  if (!id) return null;
  const near = new Set([id]);
  let parent = nodes.get(id)?.parent_id;
  while (parent && !near.has(parent)) {
    near.add(parent);
    parent = nodes.get(parent)?.parent_id;
  }
  for (const node of nodes.values()) if (node.parent_id === id) near.add(node.node_id);
  return near;
}

/** Whether the address of a page holds the search text, which is in lower case; empty text matches all. */
export const matchesSearch = ({ url }: Pick<GraphNode, "url">, search: string) =>
  !search || (url ?? "").toLowerCase().includes(search);

export function countMatches(nodes: GraphNodes, search: string): number {
  return search ? [...nodes.values()].filter((node) => matchesSearch(node, search)).length : 0;
}

/** Skipped and trusted links per page, so a page's spoken name says what the marks around it say. */
export function countLinks(links: readonly CandidateRecord[]): Map<string, LinkCounts> {
  const counts = new Map<string, LinkCounts>();
  for (const { parent_id: parent, decision } of links) {
    const { dropped, trusted } = counts.get(parent) ?? { dropped: 0, trusted: 0 };
    counts.set(parent, decision === "dropped" ? { dropped: dropped + 1, trusted } : { dropped, trusted: trusted + 1 });
  }
  return counts;
}

/**
 * The links to draw as marks beside their page: those that did not become a page themselves. A
 * trusted link turns up as a page a moment later, and must not be drawn twice.
 */
export function linksToMark(
  links: readonly CandidateRecord[],
  nodes: GraphNodes,
  isShownAt: (page: string) => boolean,
): CandidateRecord[] {
  const pages = new Set([...nodes.values()].map(({ url }) => url));
  return links.filter(({ url, parent_id: parent }) => !pages.has(url) && nodes.has(parent) && isShownAt(parent));
}
