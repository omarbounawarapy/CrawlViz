/** The words of the app's frame: the top rule, the strips under it and the empty graph. */
export const appMessages = {
  skipToContent: "Skip to content",
  home: "CrawlViz home",
  sections: "Sections",
  hasErrors: "has errors",
  loadingPage: "Loading the page…",
  backendDown: {
    before: "The backend is not answering. Start it with",
    after: "from the repository root; this page loads its data as soon as the backend is up.",
    retry: "Retry",
  },
  sample: { notice: "Synthetic sample: generated in the browser, not a real crawl.", leave: "Leave sample" },
  empty: {
    title: "No crawl to show yet.",
    lead: "CrawlViz scores every link before it fetches it. Start a crawl to watch the graph grow, then select a page to read why the crawler followed it. Red rings mark the links it judged most promising.",
    run: "Start a crawl",
    sample: "Load a synthetic sample",
  },
  status: {
    sample: "Sample playback",
    errors: (count: string, one: boolean) => `${count} ${one ? "error" : "errors"}`,
    stop: "Stop crawl",
    confirmStop: "Confirm stop",
    measurements: "Measurements",
    figures: (fetched: string, found: string) => `${fetched} fetched · ${found} found`,
  },
  feed: {
    RECORDED: ["Recorded run", "This is a recorded run. Close it to follow the live crawl again."],
    SAMPLE: ["Live feed: simulated", "The live feed of crawl updates (WebSocket) is open."],
    CONNECTED: ["Live feed: connected", "The live feed of crawl updates (WebSocket) is open."],
    CONNECTING: [
      "Live feed: connecting…",
      "No live feed of crawl updates. The graph and the run status stop updating. Settings pages still work.",
    ],
    DISCONNECTED: [
      "Live feed: disconnected",
      "No live feed of crawl updates. The graph and the run status stop updating. Settings pages still work.",
    ],
  },
  graph: {
    changeSettings: "Change settings",
    heading: "Crawl graph",
    annotationShown: (page: string) => `Annotation shown for ${page}.`,
    nothingYet: "Nothing found yet at this point. Drag the scrubber forward.",
  },
} as const;
