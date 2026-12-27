/** Priority of a link under a strategy's weights. Mirrors priority/strategy.py `_score`. */
import type { PrioritySettings } from "../crawlSettings";

/** What each part of a link's score counts for, and how much depth takes off. */
export type StrategyWeights = Partial<Record<string, number>>;

export interface ExampleLink {
  label: string;
  depth: number;
  /** The LLM's score, 0 to 1. */
  llm: number;
  features: StrategyWeights;
  /** Labelled by hand in sampleData.json. */
  onTopic: boolean;
}

export type StrategyKey = "aggressive" | "balanced" | "exploration";

const DEPTH_PENALTY = "depth_penalty";
const TOP_LINKS = 5;
const PRECISION = 1e6;

export const FEATURES = [
  "target_similarity",
  "novelty_injection",
  "coverage_gap",
  "contextual_consistency",
  "lexical_overlap",
  "cluster_distance",
  "semantic_delta",
];

const featureWeights = (weights: StrategyWeights): [string, number][] =>
  Object.entries(weights).flatMap(([key, weight]) => (key === DEPTH_PENALTY ? [] : [[key, Number(weight)]]));

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export interface PriorityParts {
  parts: { key: string; value: number }[];
  /** What the link's depth takes off; negative. */
  depth: number;
  llm: number;
  /** Clamped at 0 and rounded as Python does. */
  total: number;
}

/** What each part adds to one link's priority. */
export function priorityParts(
  link: ExampleLink,
  weights: StrategyWeights,
  nlpBias: number,
  llmBias: number,
): PriorityParts {
  const features = featureWeights(weights);
  const totalWeight = sum(features.map(([, weight]) => Math.abs(weight))) || 1;
  const parts = features.map(([key, weight]) => ({
    key,
    value: (nlpBias * weight * (link.features[key] ?? 0)) / totalWeight,
  }));
  const llm = llmBias * Math.max(0, Math.min(1, link.llm));
  const mixed = sum(parts.map(({ value }) => value)) + llm;
  const raw = mixed / (1 + link.depth * (weights[DEPTH_PENALTY] ?? 0));
  return { parts, depth: raw - mixed, llm, total: Math.round(Math.max(0, raw) * PRECISION) / PRECISION };
}

/** Link indices best first; ties keep their original order. */
export function rank(links: ExampleLink[], weights: StrategyWeights, nlpBias: number, llmBias: number): number[] {
  return links
    .map((link, index) => ({ index, total: priorityParts(link, weights, nlpBias, llmBias).total }))
    .sort((a, b) => b.total - a.total)
    .map(({ index }) => index);
}

export interface TopFive {
  count: number;
  offTopic: number;
  /** Their average depth, to one decimal. */
  depth: number;
  labels: string[];
}

/** What a strategy's top five look like on the example page. */
export function topFiveSummary(
  links: ExampleLink[],
  weights: StrategyWeights,
  nlpBias: number,
  llmBias: number,
): TopFive {
  const best = rank(links, weights, nlpBias, llmBias).slice(0, TOP_LINKS);
  const top = best.flatMap((index) => links[index] ?? []);
  const depth = sum(top.map((link) => link.depth)) / Math.max(top.length, 1);
  return {
    count: top.length,
    offTopic: top.filter(({ onTopic }) => !onTopic).length,
    depth: Math.round(depth * 10) / 10,
    labels: top.map(({ label }) => label),
  };
}

/** The weights' total without the depth penalty, which is not a feature weight. */
export const weightTotal = (weights: StrategyWeights): number =>
  sum(featureWeights(weights).map(([, weight]) => weight || 0));

/** How much the NLP score and the LLM score each count towards a priority. */
export const biases = (priority: Pick<PrioritySettings, "nlp_bias" | "llm_bias">): { nlp: number; llm: number } => ({
  nlp: priority.nlp_bias,
  llm: priority.llm_bias,
});

export interface Strategy {
  key: StrategyKey;
  title: string;
  blurb: string;
}

/** The strategies a crawl can order its queue by, as their cards describe them. */
export const STRATEGIES: Strategy[] = [
  {
    key: "aggressive",
    title: "Aggressive",
    blurb: "Heads straight for the topic. Strong links first, deep pages are penalised.",
  },
  { key: "balanced", title: "Balanced", blurb: "Mixes relevance with some novelty. A safe default." },
  {
    key: "exploration",
    title: "Exploration",
    blurb: "Seeks out pages unlike what was already seen. The LLM score matters less.",
  },
];
