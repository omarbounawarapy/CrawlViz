/** The parts of an NLP score, named and explained as in docs/glossary.md. */
export interface NlpSignal {
  /** The key the backend sends. */
  key: string;
  name: string;
  meaning: string;
}

/** In the order they are shown, so every page's breakdown reads the same way. */
export const NLP_SIGNALS: readonly NlpSignal[] = [
  {
    key: "target_similarity",
    name: "closeness to topic",
    meaning: "How close the link is to the topic's reference texts.",
  },
  {
    key: "anchor_similarity",
    name: "anchor closeness",
    meaning: "How close the link's own clickable text is to the topic.",
  },
  {
    key: "contextual_consistency",
    name: "context fit",
    meaning: "Whether the text around the link matches the page it sits on.",
  },
  {
    key: "lexical_overlap",
    name: "shared words",
    meaning: "Words the link's text shares with the page that linked to it, or with the topic's vocabulary.",
  },
  {
    key: "parent_relevance",
    name: "parent relevance",
    meaning: "How relevant the page that linked to it was.",
  },
  {
    key: "semantic_delta",
    name: "meaning shift",
    meaning: "How far the link's meaning moves from the page that linked to it.",
  },
  {
    key: "novelty_injection",
    name: "novelty",
    meaning: "How unlike the pages already seen it is. A bonus, so the crawl does not keep fetching near-copies.",
  },
  {
    key: "coverage_gap",
    name: "coverage gap",
    meaning: "Close to the topic, in a region the crawl has barely visited. A bonus.",
  },
  {
    key: "region_density",
    name: "crowding",
    meaning: "How many pages already seen lie close to it.",
  },
  {
    key: "cluster_distance",
    name: "cluster distance",
    meaning: "How far it is from the nearest group of pages seen so far.",
  },
  {
    key: "boilerplate_score",
    name: "site furniture",
    meaning:
      "How much it looks like navigation or legal text (contact, privacy, copyright). High values lower the score.",
  },
];

/** What each signal's name means, for the glossary words on the tab. */
export const SIGNAL_DEFINITIONS = Object.fromEntries(NLP_SIGNALS.map(({ name, meaning }) => [name, meaning]));

/** The signals a page has, in their fixed order; one this list does not know comes last, by its key. */
export function orderedSignals(breakdown: Record<string, number> | null | undefined): [name: string, value: number][] {
  if (!breakdown) return [];
  const known = new Set(NLP_SIGNALS.map((signal) => signal.key));
  const named = NLP_SIGNALS.flatMap(({ key, name }): [string, number][] => {
    const value = breakdown[key];
    return value === undefined ? [] : [[name, value]];
  });
  const rest = Object.entries(breakdown)
    .filter(([key]) => !known.has(key))
    .map(([key, value]): [string, number] => [key.replace(/_/g, " "), value]);
  return [...named, ...rest];
}
