export interface ArmLine {
  stroke: string;
  width: number;
  dash: string;
}

const PLAIN_WIDTH = 1.6;
const OTHER_ARM: ArmLine = { stroke: "var(--color-control)", width: PLAIN_WIDTH, dash: "12 4" };

// Arms are told apart by dash, weight and a direct label, not hue. Every line keeps 3:1
// on the paper (WCAG 1.4.11); the lighter inks rely on their dash pattern.
const ARM_LINES: Partial<Record<string, ArmLine>> = {
  cascade: { stroke: "var(--color-ink)", width: 2.5, dash: "" },
  no_llm: { stroke: "var(--color-ink-2)", width: PLAIN_WIDTH, dash: "6 3" },
  llm_all: { stroke: "var(--color-stage-scored)", width: PLAIN_WIDTH, dash: "2 3" },
  anchor_lexical: { stroke: "var(--color-control)", width: PLAIN_WIDTH, dash: "" },
  bfs: { stroke: "var(--color-control)", width: PLAIN_WIDTH, dash: "8 3 2 3" },
  random: OTHER_ARM,
  oracle: { stroke: "var(--color-vermilion)", width: PLAIN_WIDTH, dash: "4 2" },
};

/** How the arm's curve is drawn, in the chart and in its key. */
export const armLine = (id: string): ArmLine => ARM_LINES[id] ?? OTHER_ARM;
