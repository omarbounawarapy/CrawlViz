/** The words of the landing page. Text between backticks is set as code. */
export const landingMessages = {
  name: "CrawlViz",
  skip: "Skip to content",
  sections: "Sections",
  openGraph: "Open the graph",
  loadSample: "Load a sample replay",
  licence: "Apache 2.0",
  github: "GitHub",
  newTab: " (opens in a new tab)",
  hero: {
    title: "Crawl only the links worth following.",
    lead: "CrawlViz is a topic-focused web crawler. It scores every candidate link before it is fetched, draws the crawl as a live graph, and keeps the reason for every decision so you can replay it.",
    fine: "Runs locally. Open source, Apache 2.0.",
    caption:
      "Illustrative graph, not a real crawl. Circles that stand out more are further along; red rings mark links judged relevant.",
  },
  plate: {
    selective:
      "Illustrative crawl graph. Circles that stand out more are pages further along; red rings mark links judged most relevant; dashed squares are links dropped before fetching.",
    everyLink:
      "Illustrative crawl graph that follows every link: the frontier fans out by structure alone, with no relevance marks.",
    reason: ["Matches the topic; page lists", "the terms the crawl asks for."],
  },
  drift: {
    title: "A breadth-first crawl has no idea what the page means.",
    lead: "Start from “Black Hole” on Wikipedia and a structural crawl drifts into science fiction and video games within a few hops. Those pages are densely linked to the seed and entirely off topic.",
    everyLink: { name: "Follow every link.", text: "The frontier grows by structure alone." },
    selective: { name: "Follow the relevant ones.", text: "Low scorers are dropped before they are fetched." },
  },
  how: {
    nav: "How it decides",
    title: "Two stages, so the expensive one stays rare.",
    lead: "Every candidate link runs the same cascade. Cheap judgment first, costly judgment only where it is needed.",
    steps: [
      {
        name: "Embed locally",
        text: "A sentence-embedding model on your machine scores each link against the topic in milliseconds, with no network call. Most clear wins and clear misses are decided here.",
      },
      {
        name: "Ask a language model, on a budget",
        text: "The links in between go to an LLM, with a small sample of the clear ones to check the first stage. You can cap the links per page, and the calls, tokens and cost of a crawl.",
      },
      {
        name: "Write down why",
        text: "Each score, its signals and the decision go into an event log. Select a page on the graph and read the reason as a one-sentence annotation.",
      },
    ],
  },
  evidence: {
    nav: "Evidence",
    title: "On the reference run, about one link in a hundred was visited.",
    lead: "A crawl of wikimd.org, limited to 20 minutes and 600 pages, identified 50,828 links and explored 539 of them. The pages it chose kept the graph’s topical structure.",
    picture: "One hundred cells, one filled: about 1 in 100 links was explored.",
    caption: "539 explored of 50,828 identified. Each cell is one link in a hundred.",
    caveat:
      "This is a structural observation. The evaluation reports no precision or recall against ground-truth labels, and CrawlViz does not claim to beat other approaches. Method and numbers are in `docs/07-research-and-evaluation.md`.",
  },
  replay: {
    nav: "Replay",
    title: "Live and history are the same view.",
    lead: "The interface is built by replaying an event log through a reducer. Drag the timeline back and the graph returns to how it looked, with the same annotations. Errors sit on the scrubber as marked ticks.",
    picture:
      "The CrawlViz graph workspace with a sample crawl. One page is selected: the pages around it stay dark, and a panel beside the graph says how the LLM and the embeddings rated its link. A timeline runs along the bottom.",
    caption: "The workspace, loaded with the built-in synthetic sample. Not a real crawl.",
  },
  blueprint: {
    title: "Each crawl is set by a blueprint file you can read.",
    lead: "Sources, topic, extraction rules and limits live in a declarative JSON file. The repository ships two for real sites, `templates/wikiMD.json` and `templates/isi.json`, and two that run offline. A six-step editor builds them for you.",
    excerpt: "Excerpt of templates/wikiMD.json",
    caption: "Excerpt of `templates/wikiMD.json`.",
  },
  limits: {
    nav: "Limits",
    title: "What it is not.",
    items: [
      { name: "Single process", text: "One asyncio process with a local SQLite store. It is not distributed." },
      {
        name: "Research scope",
        text: "Each scoring decision can be traced. It is not built to crawl the web at scale.",
      },
      { name: "Desktop first", text: "The graph workspace is designed for desktop screens." },
    ],
  },
  start: {
    title: "Read why each page was followed or skipped.",
    how: "Clone the repository, then run `make dev` and open `localhost:5173`.",
    source: "Read the source",
  },
} as const;

/** The part of `templates/wikiMD.json` that is shown. */
export const BLUEPRINT_EXCERPT = `{
  "target_topic": "Type 2 Diabetes",
  "seeds": [{ "url": "https://www.wikimd.org/wiki/Diabetes" }],
  "scoring": { "strategy": "TOPICAL" },
  "extraction": { "mode": "document" }
}`;
