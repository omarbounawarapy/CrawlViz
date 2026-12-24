/** The links of a page that were not followed, as its run recorded them. */
import { fetchPageRecord, type PageRef } from "./pageRecord";

export type SkipReason =
  | "below_cutoff"
  | "not_sampled"
  | "depth_limit"
  | "duplicate"
  | "robots_disallowed"
  | "fetch_failed"
  | "retries_exhausted"
  | "budget_exhausted"
  | "unfetched_at_stop";

export interface SkippedLink {
  url: string;
  reason: SkipReason;
  nlp_score: number | null;
  llm_score: number | null;
  error: string | null;
}

export interface SkippedLinks extends PageRef {
  links: SkippedLink[];
  already_found: number;
  undecided: number;
}

export const fetchSkippedLinks = (runId: string | null, page: PageRef, signal: AbortSignal) =>
  fetchPageRecord<SkippedLinks>("skipped-links", runId, page, signal);
