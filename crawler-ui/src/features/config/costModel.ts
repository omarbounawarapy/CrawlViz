/**
 * What the LLM side of a crawl costs, for the example page. Links to the LLM come from the same
 * counts the funnel draws (`cascadeModel.ts`); tokens are a rough estimate from the prompt
 * wording and the text of each candidate link. Both are labelled as estimates where shown.
 */
import type { CrawlSettings, NlpSettings, PromptSettings } from "./crawlSettings";
import { cascadeCounts, type CascadeRules } from "./explainers/cascadeModel";
import { estimateTokens } from "./promptModel";

// URL, anchor text and separators of one candidate, beyond its context text.
const LINK_CHARS = 80;

export interface CostInputs extends Pick<CrawlSettings, "llm"> {
  nlp: Pick<NlpSettings, "link_context_length">;
  prompts: Pick<PromptSettings, "scoring_system" | "scoring_rules">;
  cascade: CascadeRules;
  /** The NLP scores of one page's links. */
  scores: number[];
}

export interface LlmCost {
  total: number;
  linksToLlm: number;
  callsPerPage: number;
  tokensPerPage: number;
  /** The most calls one crawl may make; null without a limit. */
  cap: number | null;
  /** How many such pages fit under the cap. */
  pagesWithinCap: number | null;
}

/** Calls and tokens for a page whose links scored `scores`. */
export function llmCost({ cascade, nlp, llm, prompts, scores }: CostInputs): LlmCost {
  const linksToLlm = cascadeCounts(scores, cascade).toLlm;
  // An empty or zero size, as a half-typed one is, means the whole page in one call.
  const batchSize = Math.max(cascade.llm_batch_size ?? 0, 0);
  const callsPerPage = Math.ceil(linksToLlm / (batchSize === 0 ? Math.max(linksToLlm, 1) : batchSize));
  const promptTokens = estimateTokens(`${prompts.scoring_system}\n${prompts.scoring_rules}`);
  const linkTokens = estimateTokens("x".repeat(Math.max(nlp.link_context_length, 0) + LINK_CHARS));
  const cap = llm.max_calls_per_crawl;
  return {
    total: scores.length,
    linksToLlm,
    callsPerPage,
    tokensPerPage: callsPerPage * promptTokens + linksToLlm * linkTokens,
    cap,
    pagesWithinCap: cap !== null && callsPerPage > 0 ? Math.floor(cap / callsPerPage) : null,
  };
}
