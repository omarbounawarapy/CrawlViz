export const SECTION_IDS = ["graph", "run", "runs", "blueprints", "data", "config", "benchmark"] as const;

export type SectionId = (typeof SECTION_IDS)[number];

export interface Section {
  label: string;
  /** The browser's name for the page. */
  title: string;
  /** What the reader comes here to find out. */
  question: string;
}

/** The pages of the app. The graph is home. */
export const SECTIONS: Readonly<Record<SectionId, Section>> = {
  graph: { label: "Graph", title: "Graph", question: "Why did the crawler traverse here?" },
  run: { label: "Run", title: "Run a crawl", question: "What am I about to run, and what did the last run do?" },
  runs: { label: "Runs", title: "Runs", question: "What did earlier crawls do?" },
  blueprints: { label: "Blueprints", title: "Blueprints", question: "What is this crawl configured to do?" },
  data: { label: "Data", title: "Extracted data", question: "What did the crawler extract?" },
  config: { label: "Config", title: "Configuration", question: "What assumptions is this crawl operating under?" },
  benchmark: {
    label: "Benchmark",
    title: "Benchmark",
    question: "Does the cascade beat the baselines, and at what cost?",
  },
};
