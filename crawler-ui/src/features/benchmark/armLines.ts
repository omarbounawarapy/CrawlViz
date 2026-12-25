// Policies are told apart by dash, weight and a direct label, not hue. Every line keeps 3:1
// on the paper (WCAG 1.4.11); the lighter inks rely on their dash pattern.
export const POLICY_STYLE = {
  cascade: { stroke: "var(--color-ink)", width: 2.5, dash: "" },
  no_llm: { stroke: "var(--color-ink-2)", width: 1.6, dash: "6 3" },
  llm_all: { stroke: "var(--color-stage-scored)", width: 1.6, dash: "2 3" },
  anchor_lexical: { stroke: "var(--color-control)", width: 1.6, dash: "" },
  bfs: { stroke: "var(--color-control)", width: 1.6, dash: "8 3 2 3" },
  random: { stroke: "var(--color-control)", width: 1.6, dash: "12 4" },
  oracle: { stroke: "var(--color-vermilion)", width: 1.6, dash: "4 2" },
};
