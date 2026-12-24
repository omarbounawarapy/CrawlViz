/** The words of the graph: its toolbar and what its pages say when focused. */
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
  foldedPages: (count: number) => `+${formatCount(count)} pages`,
  showFolded: (count: number) => `Show ${formatCount(count)} more pages`,
  seedPage: "seed page",
  depth: (depth: number | undefined) => `depth ${depth === undefined ? "unknown" : formatCount(depth)}`,
  relevance: (points: string) => `relevance ${points} of 100`,
  children: (count: number) => `${formatCount(count)} ${plural(count, "child page", "child pages")}`,
  skipped: (count: number) => `${formatCount(count)} ${plural(count, "link", "links")} skipped`,
  trusted: (count: number) => `${formatCount(count)} followed without the LLM`,
  missesSearch: "does not match the search",
} as const;
