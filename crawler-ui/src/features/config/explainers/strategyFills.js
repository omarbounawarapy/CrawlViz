/** How the parts of a priority bar are told apart. */

// Parts of a bar: four inks that each keep 3:1 on the card (WCAG 1.4.11), solid and then
// hatched, so eight parts stay apart without leaning on lightness alone. Segments are also
// split by a thin gap. The LLM part is vermilion.
const INKS = ["var(--color-ink)", "var(--color-ink-2)", "var(--color-stage-scored)", "var(--color-control)"];

export const FILLS = [
  ...INKS.map((c, i) => ({ id: `sc-fill-${i}`, color: c, hatch: false })),
  ...INKS.map((c, i) => ({ id: `sc-fill-${i + 4}`, color: c, hatch: true })),
];

export const LLM_FILL = "var(--color-vermilion)";

export const paint = (f) => (f.hatch ? `url(#${f.id})` : f.color);
