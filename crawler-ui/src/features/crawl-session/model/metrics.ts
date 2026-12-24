import type { NodeState } from "../../../../../docs/crawl_messages";
import type { CrawlState } from "./crawlState";

export interface CrawlFigures {
  nodes_created: number;
  nodes_fetched: number;
  /** From the first page found to the last one, in seconds. */
  elapsed_seconds: number;
  /** How many pages stand at each stage now. */
  stateCounts: Record<NodeState, number>;
  /** Links the cascade decided on without the LLM. */
  candidatesDropped: number;
  candidatesTrusted: number;
}

/** Counted from the pages themselves: the backend sends its own totals only when a crawl starts and ends. */
export function deriveMetrics({ nodes, candidates }: Pick<CrawlState, "nodes" | "candidates">): CrawlFigures {
  const stateCounts: Record<NodeState, number> = { CREATED: 0, FETCHED: 0, FILTERED: 0, SCORED: 0, EXPANDED: 0 };
  let first = Infinity;
  let last = 0;
  for (const { state, created_at: createdAt } of nodes.values()) {
    stateCounts[state] += 1;
    if (!createdAt) continue; // an old recording may lack it
    first = Math.min(first, createdAt);
    last = Math.max(last, createdAt);
  }
  return {
    nodes_created: nodes.size,
    // A page that is only CREATED was found and not fetched yet.
    nodes_fetched: nodes.size - stateCounts.CREATED,
    elapsed_seconds: Math.max(0, last - first),
    stateCounts,
    candidatesDropped: candidates.filter(({ decision }) => decision === "dropped").length,
    candidatesTrusted: candidates.filter(({ decision }) => decision === "trusted_no_llm").length,
  };
}
