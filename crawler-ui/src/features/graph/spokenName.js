import { formatScore } from "../../shared/lib";
import { stateWord } from "../../utils/formatters";
import { decoded } from "../../shared/lib";

/** What a page says when focused: where it points, how far it got, how promising it looked. */
export function spokenName(d, { relevance: rel, childCount: kids, ghosts: g, missesSearch }) {
  if (d.isAggregate) return `Show ${d.count} more pages`;
  const url = d.url || d.node_id || d.id;
  const parts = [decoded(url)];
  parts.push(d.depth === 0 || !d.parent_id ? "seed page" : `depth ${d.depth ?? "unknown"}`);
  if (stateWord(d.state)) parts.push(stateWord(d.state));
  if (rel != null) parts.push(`relevance ${formatScore("nlp", rel)} of 100`);
  if (kids) parts.push(`${kids} ${kids === 1 ? "child page" : "child pages"}`);
  if (g?.dropped) parts.push(`${g.dropped} ${g.dropped === 1 ? "link" : "links"} skipped`);
  if (g?.trusted) parts.push(`${g.trusted} followed without the LLM`);
  if (missesSearch) parts.push("does not match the search");
  return parts.join(", ");
}
