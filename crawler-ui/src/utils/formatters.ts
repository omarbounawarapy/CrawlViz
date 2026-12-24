// Words for a page's state and a crawl's end, and URL helpers. Numbers, times and durations are
// formatted in shared/lib/format.ts.

// How far a page got, in words.
const STATE_WORDS: Readonly<Record<string, string>> = {
  CREATED: "found",
  FETCHED: "fetched",
  FILTERED: "filtered",
  SCORED: "scored",
  EXPANDED: "expanded",
  ERROR: "failed",
  FAILED: "failed",
};

/** The word for a page's state, as it reads mid-sentence; undefined for a state this build does not know. */
export function stateWord(state: string): string | undefined {
  return STATE_WORDS[state];
}

/** The same word standing alone, as a label. */
export function stateLabel(state: string): string {
  const word = stateWord(state) ?? state;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

// Why a crawl ended, by the reason StopCrawlEvent carries (src/crawlviz/events/stop_crawl_event.py).
const STOP_REASON_WORDS: Readonly<Record<string, string>> = {
  MAX_NODES_REACHED: "page limit reached",
  MAX_DEPTH_REACHED: "depth limit reached",
  TARGET_REACHED: "target page reached",
  TIME_LIMIT_REACHED: "time limit reached",
  NO_PROGRESS: "no new pages for a while",
  FRONTIER_EXHAUSTED: "no more links to follow",
  MANUAL_STOP: "stopped by hand",
};

/** A reason this build does not know still reads as words: "SOME_REASON" gives "some reason". */
export function stopReasonWords(reason: string): string {
  return STOP_REASON_WORDS[reason] ?? reason.toLowerCase().replace(/_/g, " ");
}

export function shortId(id: string | number | null | undefined, len = 8): string {
  if (id == null || id === "") return "—";
  return String(id).length > len ? `${String(id).slice(0, len)}…` : String(id);
}

export function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url || "";
  }
}

/** The path of an address as a reader writes it: "/Université", not "/Universit%C3%A9". */
export function pathOf(url: string): string {
  if (!URL.canParse(url)) return url || "";
  const { pathname, search } = new URL(url);
  const path = `${pathname}${search}` || "/";
  try {
    return decodeURI(path);
  } catch {
    return path; // a percent sign that starts no code
  }
}

/** Whether a score field holds a score. A score of 0 is a score; null, undefined, "" and NaN are not. */
export function hasScore(value: unknown): boolean {
  return value != null && value !== "" && !Number.isNaN(value);
}
