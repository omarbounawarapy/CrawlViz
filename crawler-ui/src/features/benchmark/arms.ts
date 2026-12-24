/** The arms of the benchmark in plain words. The ids are those of the result files. */
const ARM_NAMES: Record<string, string> = {
  cascade: "The cascade",
  no_llm: "The cascade without the LLM",
  llm_all: "Every link to the LLM",
  anchor_lexical: "Words shared with the link text",
  bfs: "Breadth first",
  random: "Random order",
  oracle: "Best possible order",
};

/** The arm's plain name; its id for an arm this version does not know. */
export const armName = (id: string): string => ARM_NAMES[id] ?? id;
