/** The words of the LLM cost estimate. */
import { formatCount, formatDecimal, plural } from "../../../shared/lib";

export const costMessages = {
  title: "LLM cost (estimate)",
  page: (toLlm: number, total: number, calls: number, tokens: number) =>
    `On the example page, ${formatCount(toLlm)} of ${formatCount(total)} links go to the LLM in ${formatCount(calls)} ${plural(calls, "call", "calls")}, about ${formatCount(tokens)} tokens. A token is about four characters of English text.`,
  crawl: (pages: number, calls: number, tokens: number) =>
    `No call cap. A crawl of ${formatCount(pages)} pages like this one makes about ${formatCount(calls)} calls and about ${formatCount(tokens)} tokens`,
  priced: (dollars: number) => `, about $${formatDecimal(dollars, 2)} at the price you typed.`,
  capped: (cap: number, pages: number) =>
    `Call cap ${formatCount(cap)} per crawl, enough for about ${formatCount(pages)} ${plural(pages, "page", "pages")} like this one. Past the cap the rest is scored on NLP alone.`,
  price: "Price per million input tokens (for this estimate only, not saved)",
} as const;
