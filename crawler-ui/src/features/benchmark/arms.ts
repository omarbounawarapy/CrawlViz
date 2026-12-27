/** The arms of the benchmark in plain words, in reading order. The ids are those of the result files. */
const ARM_NAMES: Partial<Record<string, string>> = {
  cascade: "The cascade",
  no_llm: "The cascade without the LLM",
  llm_all: "Every link to the LLM",
  anchor_lexical: "Words shared with the link text",
  bfs: "Breadth first",
  random: "Random order",
  oracle: "Best possible order",
};

const ARM_ORDER = Object.keys(ARM_NAMES);

/** The arm's plain name; its id for an arm this version does not know. */
export const armName = (id: string): string => ARM_NAMES[id] ?? id;

/** The arms that have results, in reading order; those this version does not know come last. */
export const armsIn = (results: Record<string, unknown>): string[] => [
  ...ARM_ORDER.filter((id) => id in results),
  ...Object.keys(results).filter((id) => !ARM_ORDER.includes(id)),
];
