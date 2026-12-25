/** The words of the start screen. */
export const loadingMessages = {
  title: "CrawlViz",
  label: "Loading CrawlViz",
  tips: [
    "This screen only loads the app. No crawl is running.",
    "A local embedding pass runs first. It costs milliseconds.",
    "The language model judges the links the embeddings cannot settle.",
    "Every decision is logged, so the crawl can be replayed.",
    "Red rings mark the links the crawler judged most promising.",
  ],
  ready: "Ready.",
  skip: "Skip",
} as const;
