import { decoded, formatScore } from "../../shared/lib";
import { stateWord } from "../../utils/formatters";
import type { GraphNode } from "./graphTypes";
import { graphMessages as copy } from "./messages";

export interface SpokenFacts {
  /** 0 to 1, or null when the page has not been judged. */
  relevance: number | null;
  childCount: number;
  /** Links on the page that were never fetched. */
  ghosts?: { dropped: number; trusted: number };
  missesSearch: boolean;
}

/** What a page says when focused: where it points, how far it got, how promising it looked. */
export function spokenName(
  d: GraphNode,
  { relevance: rel, childCount: kids, ghosts: g, missesSearch }: SpokenFacts,
): string {
  if (d.isAggregate) return copy.showFolded(d.count);
  const url = d.url || d.node_id;
  const parts = [decoded(url)];
  parts.push(d.depth === 0 || !d.parent_id ? copy.seedPage : copy.depth(d.depth));
  const reached = d.state && stateWord(d.state);
  if (reached) parts.push(reached);
  if (rel != null) parts.push(copy.relevance(formatScore("nlp", rel)));
  if (kids) parts.push(copy.children(kids));
  if (g?.dropped) parts.push(copy.skipped(g.dropped));
  if (g?.trusted) parts.push(copy.trusted(g.trusted));
  if (missesSearch) parts.push(copy.missesSearch);
  return parts.join(", ");
}
