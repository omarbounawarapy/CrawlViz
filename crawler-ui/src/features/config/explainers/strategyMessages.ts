/** The words of the priority strategies' picture. */
import { formatCount, formatDecimal, formatRounded, plural } from "../../../shared/lib";

/** A feature's key in words: "target_similarity" is "target similarity". */
export const featureName = (key: string): string => key.replace(/_/g, " ");

export const strategyMessages = {
  title: "Priority strategies",
  summary: "Higher is crawled sooner. Bars add up the parts of each link's score.",
  choice: "Priority strategy, which orders the queue",
  topFive: (count: number, offTopic: number, depth: number) =>
    `Top ${formatCount(count)} of the example page: ${formatCount(offTopic)} off topic, average depth ${formatRounded(depth, 1)}.`,
  twin: (strategy: string) => ` Same five links as ${strategy}.`,
  isDefault: "Default strategy",
  ranked: (note: string, count: number, strategy: string) =>
    `${note} ${formatCount(count)} ${plural(count, "link", "links")} found on one page, ranked by the ${strategy} strategy. Click a card to make it the default for crawls that do not choose one.`,
  bars: "Bar length: priority score, split into the parts that add it up. The number on the right is the total (higher is crawled sooner).",
  order: (strategy: string) => `Example links in ${strategy} order`,
  depth: (depth: number) => ` · depth ${formatCount(depth)}`,
  bar: (total: number, parts: { name: string; value: number }[]) =>
    `Priority ${formatDecimal(total, 1)}: ${parts.map(({ name, value }) => `${name} ${formatDecimal(value, 2)}`).join(", ")}`,
  llmScore: "LLM score",
  longest: (total: number) => `${formatDecimal(total, 1)} (longest bar)`,
  legend: "Bar parts",
  weights: (strategy: string) => `Weights of the ${strategy} strategy`,
  weightSum: (total: number) =>
    `The weights add up to ${formatDecimal(total, 2)}. Only their proportions count; the NLP share above sets how much they weigh against the LLM score.`,
  reset: (strategy: string) => `Reset ${strategy} to default`,
} as const;

/**
 * What each weight measures. Matches the features in nlp/feature_extractor.py; a feature without
 * a line here is shown by its name alone.
 */
export const FEATURE_HINTS: Partial<Record<string, string>> = {
  target_similarity: "How close the link is to the topic's reference texts",
  novelty_injection: "How unlike the pages already seen it is",
  coverage_gap: "Close to the topic, in a region the crawl has barely covered",
  contextual_consistency: "Whether the text around the link matches the page it sits on",
  lexical_overlap: "Words shared by the link's anchor text and the page that linked to it",
  cluster_distance: "How far it is from the nearest cluster of pages seen so far",
  semantic_delta: "How far its meaning moves from the page that linked to it",
  region_density: "How many pages already seen lie close to it",
  anchor_similarity: "How close its anchor text is to the topic",
  parent_relevance: "How relevant the page that linked to it was",
  boilerplate_score: "How much it looks like site furniture (contact, privacy, copyright)",
  depth_penalty: "How much less a link counts for each level of depth",
};
