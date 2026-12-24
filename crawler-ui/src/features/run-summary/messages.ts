/** The words of the summary shown when a crawl has ended. */
export const summaryMessages = {
  title: "Crawl summary",
  figures: {
    fetched: "Pages fetched",
    followed: "Pages followed",
    calls: "LLM calls",
    tokens: "LLM tokens",
    duration: "Duration",
  },
  ofFound: (fetched: string, found: string) => `${fetched} of ${found} found`,
  callsAndCached: (calls: string, cached: string) => `${calls}, ${cached} from cache`,
  best: (count: number) => (count === 1 ? "Best page" : `Best ${String(count)} pages`),
  bestNote: "By priority, among the pages it fetched. Open one to see why.",
  priority: (value: string) => `priority ${value}`,
  startPageFailed:
    "The start page could not be fetched, so there was nothing to follow. Select it in the graph to see why, then check its address in the blueprint.",
  noLinksOnStartPage:
    "The start page was read, but it held no link to follow. Some sites need JavaScript or answer crawlers with a check page, and CrawlViz cannot read those. Compare the page in your browser, and check the link XPath in the blueprint.",
  noScores: "No fetched page has a priority, so there is no best page to show.",
};
