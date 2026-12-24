/** The words of the crawl health strip. Reasons are the backend's codes (contracts/subsystem_status.py). */
import type { SubsystemName, SubsystemState } from "../crawl-session";

export interface Notice {
  happened: string;
  next: string;
}

export const healthMessages = {
  title: "Crawl health",
  names: {
    embedder: "Embedding model",
    space: "Topic space",
    llm: "LLM",
    fetch: "Fetching",
    robots: "robots.txt",
    export: "Export",
  } satisfies Record<SubsystemName, string>,
  states: {
    off: "Off",
    starting: "Starting",
    ready: "Ready",
    waiting: "Waiting",
    failed: "Failed",
  } satisfies Record<SubsystemState, string>,
  triesAgain: (time: string) => `Tries again at ${time}.`,
  calls: (used: string, limit: string | null) =>
    limit === null ? `${used} LLM calls` : `${used} of ${limit} LLM calls`,
  fromCache: (count: string) => `${count} from cache`,
  notRecorded: (count: string) => `${count} without a recorded answer`,
  refused: (count: string) => `${count} not made, limit reached`,
  notSaved: {
    happened: "Some LLM calls could not be saved with the run.",
    next: "The crawl goes on, but the Why tab and a repeat on recorded answers will miss them. Check the free disk space.",
  } satisfies Notice,
  usage: "LLM use",
} as const;

const NOTICES: Record<SubsystemName, Record<string, Notice>> = {
  embedder: {
    loading_model: { happened: "Loading the embedding model.", next: "The first load can take a minute." },
    model_missing: {
      happened: "The embedding model is not on this computer.",
      next: "Run make model once to download it, then start the crawl again.",
    },
    load_failed: {
      happened: "The embedding model could not be loaded.",
      next: "Check the model name under Configuration, or read the backend log for the cause.",
    },
  },
  space: {
    waiting_for_embedder: { happened: "The topic space waits for the embedding model.", next: "Nothing to do." },
    loading_saved: { happened: "Loading the saved topic space.", next: "Nothing to do." },
    building: {
      happened: "Building the topic space: the LLM describes the topic first.",
      next: "This happens once for each blueprint that saves its space.",
    },
    build_failed: {
      happened: "The topic space could not be built.",
      next: "Check that the blueprint's expansion model answers and its key is set, then start again.",
    },
  },
  llm: {
    keys_missing: { happened: "There is no API key for this provider.", next: "Add one under Configuration, Keys." },
    rate_limited: {
      happened: "The LLM provider asked the crawler to slow down.",
      next: "The crawl goes on by itself. More keys or fewer scoring workers help.",
    },
    budget_exhausted: {
      happened: "The crawl has used all its LLM calls.",
      next: "The other links are ranked without the LLM. Raise the limit under Configuration for the next crawl.",
    },
    provider_error: {
      happened: "The LLM provider answers with errors.",
      next: "Check the model name and the key. Pages are scored again a few times before they are given up.",
    },
  },
  fetch: {
    rate_limited: {
      happened: "A site asked the crawler to slow down.",
      next: "The crawl goes on by itself. A longer delay between requests avoids this.",
    },
    backing_off: { happened: "A site is overloaded, so the crawler is giving it time.", next: "Nothing to do." },
    network_errors: {
      happened: "Several requests in a row got no answer.",
      next: "Check the internet connection and that the site is up.",
    },
  },
  robots: {
    loading_rules: { happened: "Reading the first site's robots.txt.", next: "Nothing to do." },
    rules_unavailable: {
      happened: "A site's robots.txt could not be read, so its pages are left alone.",
      next: "They are tried again when the file can be read.",
    },
  },
  export: {
    write_failed: {
      happened: "Some extracted rows could not be saved.",
      next: "Check that the disk has free space and the export folder can be written.",
    },
  },
};

const UNKNOWN_REASON: Notice = {
  happened: "This part reported a problem this page does not know.",
  next: "Reload the page; if it stays, read the backend log.",
};

/** What happened and what to do about it, for a part that is starting, waiting or failed. */
export function noticeFor(subsystem: SubsystemName, reason: string | null): Notice {
  return (reason !== null && NOTICES[subsystem][reason]) || UNKNOWN_REASON;
}
