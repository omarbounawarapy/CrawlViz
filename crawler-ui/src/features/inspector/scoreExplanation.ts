/** Why a page got its score, as its run recorded it: the API call and its types. */
import { fetchPageRecord, type PageRef } from "./pageRecord";

export type CascadeStep = "seed" | "sent_to_llm" | "llm_gave_no_score" | "trusted_without_llm" | "not_recorded";

/** The cut-offs in force when the crawl started. */
export interface CascadeSettings {
  /** True when the cut-offs are percentiles of each page's own links, not fixed NLP scores. */
  percentile_bucketing: boolean;
  low_threshold: number;
  high_threshold: number;
  low_percentile: number;
  high_percentile: number;
  percentile_min_links: number;
  high_score_llm_fraction: number;
  low_score_sample_fraction: number;
  max_llm_links_per_node: number | null;
}

/** The call that scored the link. Prompt and reply hold text of web pages. */
export interface LlmCall {
  provider: string;
  model: string;
  started_at: string;
  latency_ms: number;
  attempts: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number | null;
  cache_hit: boolean;
  outcome: string;
  prompt_hash: string | null;
  rendered_prompt: string | null;
  raw_reply: string | null;
}

export interface ScoreExplanation {
  node_id: string;
  url: string;
  parent_id: string | null;
  step: CascadeStep;
  nlp_score: number | null;
  nlp_signals: Record<string, number>;
  llm_score: number | null;
  priority: number | null;
  priority_strategy: string | null;
  cascade: CascadeSettings | null;
  llm_call: LlmCall | null;
}

export const fetchScoreExplanation = (runId: string | null, page: PageRef, signal: AbortSignal) =>
  fetchPageRecord<ScoreExplanation>("explanation", runId, page, signal);
