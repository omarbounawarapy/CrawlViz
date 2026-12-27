/**
 * How the parts of a priority bar are told apart: four inks that each keep 3:1 on the card
 * (WCAG 1.4.11), solid and then hatched, so eight parts stay apart without leaning on lightness
 * alone. The LLM's part is vermilion.
 */
const INKS = ["var(--color-ink)", "var(--color-ink-2)", "var(--color-stage-scored)", "var(--color-control)"];

export const LLM_FILL = "var(--color-vermilion)";

const hatched = (ink: string) => `repeating-linear-gradient(45deg, ${ink} 0 2px, var(--color-sheet) 2px 4px)`;

const FILLS = [...INKS, ...INKS.map(hatched)];

/** The CSS background of the bar's part number `index`. */
export const partFill = (index: number): string => FILLS[index % FILLS.length] ?? LLM_FILL;
