// The LLM calls a whole crawl may make, for pages that call the LLM the way the
// example page does. Used where a crawl is about to start (Run, Blueprints review).
import { useMemo } from "react";
import { useApiResource } from "../../shared/api";
import { fetchConfig } from "./api";
import { withPatch } from "./configModel";
import { llmCost } from "./costModel";
import sample from "./explainers/sampleData.json";

/** Calls and tokens for `pages` pages, capped by the per-crawl call limit; `uncapped` is without it. */
export function crawlEstimate(cost, pages) {
  const perPage = cost.callsPerPage;
  const raw = perPage * pages;
  const calls = cost.cap === null ? raw : Math.min(raw, cost.cap);
  return { calls, uncapped: raw, tokens: cost.tokensPerPage * pages, capped: cost.cap !== null && raw > cost.cap };
}

/**
 * The estimate for `pages` pages under the saved settings and `overrides`; null until they have loaded.
 * @param {unknown} pages
 * @param {Record<string, unknown> | null} [overrides]
 * @returns {{ calls: number, uncapped: number, tokens: number, capped: boolean } | null}
 */
export function useCrawlCost(pages, overrides = null) {
  const { data: saved } = useApiResource("settings", fetchConfig);
  const settings = useMemo(() => (saved && overrides ? withPatch(saved, overrides) : saved), [saved, overrides]);
  const cost = useMemo(
    () =>
      settings &&
      llmCost({
        cascade: settings.scoring_cascade,
        nlp: settings.nlp,
        llm: settings.llm,
        prompts: settings.prompts,
        scores: sample.cascadeScores,
      }),
    [settings],
  );
  if (!cost || !Number.isFinite(Number(pages))) return null;
  return crawlEstimate(cost, Number(pages));
}
