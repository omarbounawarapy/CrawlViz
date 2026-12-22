// Policies are told apart by dash, weight and a direct label, not hue. Every line keeps 3:1
// on the paper (WCAG 1.4.11); the lighter inks rely on their dash pattern.
export const POLICY_STYLE = {
  cascade: { stroke: "#0f1b2d", width: 2.5, dash: "" },
  no_llm: { stroke: "#33435a", width: 1.6, dash: "6 3" },
  llm_all: { stroke: "#56657a", width: 1.6, dash: "2 3" },
  anchor_lexical: { stroke: "#707d90", width: 1.6, dash: "" },
  bfs: { stroke: "#707d90", width: 1.6, dash: "8 3 2 3" },
  random: { stroke: "#707d90", width: 1.6, dash: "12 4" },
  oracle: { stroke: "#c7311a", width: 1.6, dash: "4 2" },
};
