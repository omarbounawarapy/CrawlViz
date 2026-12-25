/**
 * The LLM calls a whole crawl may make, for pages that call the LLM the way the example page
 * does. Used where a crawl is about to start (Run, the blueprint review).
 */
import { useMemo } from "react";
import { useApiResource } from "../../shared/api";
import { fetchConfig } from "./api";
import { llmCost, type LlmCost } from "./costModel";
import { crawlSettings } from "./crawlSettings";
import sample from "./explainers/sampleData.json";
import { withPatch, type SettingsValues } from "./settingsValues";

export interface CrawlEstimate {
  calls: number;
  /** The calls without the limit per crawl. */
  uncapped: number;
  tokens: number;
  capped: boolean;
}

type PageCost = Pick<LlmCost, "callsPerPage" | "tokensPerPage" | "cap">;

/** Calls and tokens for `pages` pages, capped by the limit of calls per crawl. */
export function crawlEstimate({ callsPerPage, tokensPerPage, cap }: PageCost, pages: number): CrawlEstimate {
  const uncapped = callsPerPage * pages;
  const calls = Math.min(uncapped, cap ?? uncapped);
  return { calls, uncapped, tokens: tokensPerPage * pages, capped: calls < uncapped };
}

function costOf(values: SettingsValues): LlmCost {
  const { scoring_cascade, nlp, llm, prompts } = crawlSettings(values);
  return llmCost({ cascade: scoring_cascade, nlp, llm, prompts, scores: sample.cascadeScores });
}

/** The estimate for `pages` pages under the saved settings and `overrides`; null until they have loaded. */
export function useCrawlCost(pages: unknown, overrides: SettingsValues | null = null): CrawlEstimate | null {
  const { data: saved } = useApiResource("settings", fetchConfig);
  const cost = useMemo(() => (saved ? costOf(withPatch(saved, overrides ?? {})) : null), [saved, overrides]);
  const count = Number(pages);
  return cost && Number.isFinite(count) ? crawlEstimate(cost, count) : null;
}
