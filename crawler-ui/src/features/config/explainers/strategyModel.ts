// Priority of a link under a strategy's weights. Mirrors priority/strategy.py `_score`.

export const FEATURES = [
  "target_similarity",
  "novelty_injection",
  "coverage_gap",
  "contextual_consistency",
  "lexical_overlap",
  "cluster_distance",
  "semantic_delta",
];

/** Weight keys the backend accepts besides FEATURES and the depth penalty. */
export const EXTRA_FEATURES = ["region_density", "anchor_similarity", "parent_relevance", "boilerplate_score"];

/** Per-part contribution to one link's priority; `total` is clamped at 0 and rounded like Python. */
export function priorityParts(link, weights, nlpBias, llmBias) {
  const features = Object.entries(weights).filter(([key]) => key !== "depth_penalty");
  const totalWeight = features.reduce((a, [, w]) => a + Math.abs(w), 0) || 1;
  const parts = features.map(([key, w]) => ({ key, value: (nlpBias * w * (link.features[key] ?? 0)) / totalWeight }));
  const llm = llmBias * Math.max(0, Math.min(1, link.llm ?? 0));
  const mixed = parts.reduce((a, p) => a + p.value, 0) + llm;
  const raw = mixed / (1 + link.depth * (weights.depth_penalty ?? 0));
  const depth = raw - mixed;
  return { parts, depth, llm, total: Math.round(Math.max(0, raw) * 1e6) / 1e6 };
}

/** Link indices best first; ties keep their original order. */
export function rank(links, weights, nlpBias, llmBias) {
  return links
    .map((l, i) => ({ i, p: priorityParts(l, weights, nlpBias, llmBias).total }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.i);
}

/**
 * What a strategy's top five look like on the example page: how many are off
 * topic (`onTopic` is hand-labelled in sampleData.json) and their average depth.
 */
export function topFiveSummary(links, weights, nlpBias, llmBias) {
  const top = rank(links, weights, nlpBias, llmBias)
    .slice(0, 5)
    .map((i) => links[i]);
  const offTopic = top.filter((l) => l.onTopic === false).length;
  const depth = top.length ? top.reduce((a, l) => a + l.depth, 0) / top.length : 0;
  return {
    count: top.length,
    offTopic,
    depth: Math.round(depth * 10) / 10,
    labels: top.map((l) => l.label),
  };
}

/** The weights' total without the depth penalty, which is not a feature weight. */
export function weightTotal(weights) {
  return Object.entries(weights ?? {})
    .filter(([key]) => key !== "depth_penalty")
    .reduce((a, [, w]) => a + (Number(w) || 0), 0);
}

const DEFAULT_NLP_BIAS = 60;
const DEFAULT_LLM_BIAS = 40;

/** How much the NLP score and the LLM score each count towards a priority. */
export const biases = (priority) => ({
  nlp: Number(priority?.nlp_bias ?? DEFAULT_NLP_BIAS),
  llm: Number(priority?.llm_bias ?? DEFAULT_LLM_BIAS),
});

/** The strategies a crawl can order its queue by, as their cards describe them. */
export const STRATEGIES = [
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
