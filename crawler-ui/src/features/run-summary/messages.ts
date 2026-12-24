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
  noScores: "No fetched page has a priority, so there is no best page to show.",
};
