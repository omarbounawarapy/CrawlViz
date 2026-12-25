/** The words of the start screen. */
export const loadingMessages = {
  title: "CrawlViz",
  label: "Loading CrawlViz",
  tips: [
    "This screen only loads the app. No crawl is running.",
    "A local embedding pass runs first. It costs milliseconds.",
    "Only mid-confidence links reach the language model.",
    "Every decision is logged, so the crawl can be replayed.",
    "Red rings mark the links the crawler judged most promising.",
  ],
  ready: "Ready.",
  skip: "Skip",
} as const;
