/** The words of the cascade's picture. */
import { formatCount, plural } from "../../../shared/lib";

const links = (count: number) => `${formatCount(count)} ${plural(count, "link", "links")}`;

export const cascadeMessages = {
  title: "What the cascade does with one page",
  summary: (total: number, dropped: number, toLlm: number, trusted: number) =>
    `Of ${links(total)}: ${formatCount(dropped)} dropped, ${formatCount(toLlm)} sent to the LLM, ${formatCount(trusted)} trusted without one.`,
  heldBack: (count: number) => ` ${formatCount(count)} more were held back by the per-page cap.`,
  histogram: (total: number, low: string, high: string) =>
    `Histogram of ${formatCount(total)} example link scores. Cut-offs at ${low} and ${high}.`,
  weakest: "0 (weakest)",
  strongest: "1 (strongest)",
  axis: "NLP similarity score of each link, from 0 to 1 (bars: number of links)",
  movedCuts: "cut-offs moved to this page's own percentiles",
  smallPage: (minimum: number) =>
    `This page has fewer than ${links(minimum)}, so none is dropped and only the high cut-off applies.`,
  fates: (total: number) => `Links on this page by what happens to them, out of ${formatCount(total)}:`,
  dropped: "Low: dropped",
  kept: "Low: kept to explore, to the LLM",
  middle: "Middle band: always to the LLM",
  random: "High: random picks to the LLM",
  top: "High: top-ranked to the LLM",
  trusted: "High: trusted, no LLM",
  band: "Every link in the middle band goes to the LLM. The band is the space between the two cut-off sliders (low and high threshold, or the percentiles when bucketing is on): raise the low cut-off or lower the high one to shrink it and send fewer links to the LLM.",
  cap: (kept: number, bound: number, trusted: number) =>
    `The cap of ${links(kept)} per page keeps only the best-scored of the ${formatCount(bound)} bound for the LLM; the other ${formatCount(trusted)} are trusted on their NLP score.`,
} as const;
