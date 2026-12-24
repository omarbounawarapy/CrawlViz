/** The words of the graph's toolbar. */
import { formatCount, plural } from "../../shared/lib";

export const graphMessages = {
  find: "Find a page by URL",
  findExample: "Find a URL…",
  matches: (count: number) => `${formatCount(count)} ${plural(count, "page matches", "pages match")}`,
  showSkipped: (count: number) => `Show ${formatCount(count)} ${plural(count, "link", "links")} the crawler skipped`,
  readAnnotation: "Read the annotation",
  folded: (shown: number, total: number) =>
    `Showing the ${formatCount(shown)} most important of ${formatCount(total)} pages, so each stays legible.`,
  unfolded: (total: number) => `Showing all ${formatCount(total)} pages.`,
  showAll: "Show all",
  fold: "Fold to important",
} as const;
