/**
 * Counts for the cascade funnel. Mirrors ScoreStage.bucket_links
 * (src/crawlviz/scoring/score_stage.py); tested against fixtures the Python code wrote.
 */
import type { CascadeSettings } from "../crawlSettings";

/** numpy.percentile with linear interpolation; `p` in 0-100. */
function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = ((sorted.length - 1) * p) / 100;
  const below = sorted[Math.floor(at)] ?? 0;
  const above = sorted[Math.ceil(at)] ?? below;
  return below + (above - below) * (at - Math.floor(at));
}

/** The nearest whole number: a crawl rounds up or down by chance, and is right on average. */
const typicalBudget = (exact: number) => Math.floor(exact) + (exact - Math.floor(exact) > 0.5 ? 1 : 0);

type CutOffs = "low_threshold" | "high_threshold";
type Shares = "low_score_sample_fraction" | "high_score_llm_fraction" | "high_score_random_fraction";
/** The cascade's settings; the ones past the cut-offs and the shares may be left out. */
export type CascadeRules = Pick<CascadeSettings, CutOffs | Shares> & Partial<CascadeSettings>;

export interface CascadeCounts {
  total: number;
  lowCut: number;
  highCut: number;
  usedPercentiles: boolean;
  low: number;
  mid: number;
  high: number;
  lowKept: number;
  lowDropped: number;
  highRandom: number;
  highTop: number;
  highTrusted: number;
  /** Links chosen for the LLM that the cap per page leaves out. */
  capped: number;
  toLlm: number;
  trusted: number;
  dropped: number;
}

const DEFAULT_MIN_LINKS = 10;

/**
 * What the cascade does with a page whose links scored `scores`.
 * Without the optional settings it buckets by the fixed cut-offs and has no cap.
 */
export function cascadeCounts(scores: number[], cfg: CascadeRules): CascadeCounts {
  let lowCut = cfg.low_threshold;
  let highCut = cfg.high_threshold;
  const byPercentile = cfg.percentile_bucketing ?? false;
  const usedPercentiles = byPercentile && scores.length >= (cfg.percentile_min_links ?? DEFAULT_MIN_LINKS);
  // A small page has no low links: a fixed cut-off could drop them all and end the crawl there.
  const dropsNone = byPercentile && !usedPercentiles;
  if (usedPercentiles) {
    lowCut = percentile(scores, cfg.low_percentile ?? 0);
    highCut = percentile(scores, cfg.high_percentile ?? 100);
  } else if (dropsNone) {
    lowCut = 0;
  }
  const low = dropsNone ? 0 : scores.filter((score) => score < lowCut).length;
  const high = scores.filter((score) => score > highCut && (dropsNone || score >= lowCut)).length;
  const mid = scores.length - low - high;

  const lowKept = Math.min(typicalBudget(low * cfg.low_score_sample_fraction), low);
  const highBudget = Math.min(typicalBudget(high * cfg.high_score_llm_fraction), high);
  const highRandom = Math.min(typicalBudget(highBudget * cfg.high_score_random_fraction), high);
  const highTop = Math.min(Math.max(highBudget - highRandom, 0), high - highRandom);
  const highTrusted = high - highRandom - highTop;

  const chosen = lowKept + mid + highRandom + highTop;
  const toLlm = Math.min(chosen, cfg.max_llm_links_per_node ?? chosen);
  const capped = chosen - toLlm;
  return {
    total: scores.length,
    lowCut,
    highCut,
    usedPercentiles,
    low,
    mid,
    high,
    lowKept,
    lowDropped: low - lowKept,
    highRandom,
    highTop,
    highTrusted,
    capped,
    toLlm,
    trusted: highTrusted + capped,
    dropped: low - lowKept,
  };
}
