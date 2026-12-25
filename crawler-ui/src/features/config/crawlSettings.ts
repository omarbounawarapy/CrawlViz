/**
 * The settings this feature computes with, by name. The rest of the page edits whatever the
 * schema lists; the examples, the cost estimate and the suggestions read these.
 */
import type { SettingsValues } from "./settingsValues";

export interface FetchSettings {
  min_delay: number;
  jitter_max: number;
  backoff_start: number;
  backoff_max: number;
  backoff_growth: number;
  backoff_success_decay: number;
  backoff_failure_decay: number;
  respect_robots: boolean;
}

export interface PipelineSettings {
  workers: number;
  max_queue_size: number | null;
}

export interface CascadeSettings {
  percentile_bucketing: boolean;
  low_threshold: number;
  high_threshold: number;
  low_percentile: number;
  high_percentile: number;
  percentile_min_links: number;
  low_score_sample_fraction: number;
  high_score_llm_fraction: number;
  high_score_random_fraction: number;
  max_llm_links_per_node: number | null;
  llm_batch_size: number | null;
}

export interface PrioritySettings {
  nlp_bias: number;
  llm_bias: number;
  /** What each part of a link's score counts for, for each strategy. */
  aggressive_weights: Partial<Record<string, number>>;
  balanced_weights: Partial<Record<string, number>>;
  exploration_weights: Partial<Record<string, number>>;
}

export interface NlpSettings {
  target_top_k: number;
  cluster_eps: number;
  cluster_min_samples: number;
  link_context_length: number;
}

export interface PromptSettings {
  scoring_system: string;
  scoring_rules: string;
  /** The wording of each scoring focus. */
  strategy_contexts: Record<string, string>;
}

export interface CrawlSettings {
  fetch: FetchSettings;
  pipelines: Record<string, PipelineSettings>;
  scoring_cascade: CascadeSettings & { default_priority_strategy: string };
  priority: PrioritySettings;
  nlp: NlpSettings;
  retries: { max_request_retries: number };
  export: { batch_size: number };
  providers: { endpoints: Record<string, string> };
  llm: { max_calls_per_crawl: number | null };
  prompts: PromptSettings;
}

/** Whole settings as the backend serves them, which checks them against the schema. */
export const crawlSettings = (values: SettingsValues): CrawlSettings => values as unknown as CrawlSettings;
