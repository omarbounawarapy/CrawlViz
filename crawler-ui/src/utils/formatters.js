// Event summaries and URL helpers for the pages. Numbers, times and durations are formatted
// in shared/lib/format.ts.
import { MISSING, formatDecimal } from "../shared/lib";

// How far a page got, in words.
const STATE_WORDS = {
  CREATED: "found",
  FETCHED: "fetched",
  FILTERED: "filtered",
  SCORED: "scored",
  EXPANDED: "expanded",
  ERROR: "failed",
  FAILED: "failed",
};

/** The word for a page's state, as it reads mid-sentence; undefined for a state this build does not know. */
export function stateWord(state) {
  return STATE_WORDS[state];
}

/** The same word standing alone, as a label. */
export function stateLabel(state) {
  const word = stateWord(state) ?? String(state);
  return word.charAt(0).toUpperCase() + word.slice(1);
}

// Why a crawl ended, by the reason StopCrawlEvent carries (src/crawlviz/events/stop_crawl_event.py).
const STOP_REASON_WORDS = {
  MAX_NODES_REACHED: "page limit reached",
  MAX_DEPTH_REACHED: "depth limit reached",
  TARGET_REACHED: "target page reached",
  TIME_LIMIT_REACHED: "time limit reached",
  NO_PROGRESS: "no new pages for a while",
  FRONTIER_EXHAUSTED: "no more links to follow",
  MANUAL_STOP: "stopped by hand",
};

/** A reason this build does not know still reads as words: "SOME_REASON" gives "some reason". */
export function stopReasonWords(reason) {
  return STOP_REASON_WORDS[reason] ?? String(reason).toLowerCase().replace(/_/g, " ");
}

const withUnit = (value, unit) => (unit ? `${value} ${unit}` : String(value));

/** One changed setting: "Fetch min delay 1 s → 3 s", or "Score workers 2 → 4". */
function settingChangeText({ path, old, new: now, unit }) {
  const words = path.replace(/^pipelines\./, "").replace(/[._]/g, " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} ${withUnit(old, unit)} → ${withUnit(now, unit)}`;
}

export function eventSummary(ev) {
  switch (ev.type) {
    case "NODE_ADDED":
      return ev.node?.url?.split("/").pop() || ev.node?.node_id;
    case "NODE_STATE_CHANGED":
      return `${ev.node_id?.slice(0, 6)}… is now ${stateWord(ev.state) ?? String(ev.state).toLowerCase()}`;
    case "NODE_EXPANDED":
      return `${ev.parent_id?.slice(0, 6)}… opened ${ev.children_count} ${ev.children_count === 1 ? "link" : "links"}`;
    case "SNAPSHOT_FULL":
      return `${ev.nodes?.length ?? 0} nodes`;
    case "CRAWL_STOPPED":
      return ev.reason ? stopReasonWords(ev.reason) : "";
    case "__CRAWL_ENDED":
      if (ev.crawl_state === "failed") return "the crawl failed";
      return ev.crawl_state === "idle" ? "cut off when the backend restarted" : "";
    // V2 additions
    case "PIPELINE_EVENT":
      return `${ev.stage} ${ev.phase}${ev.detail ? ": " + ev.detail : ""}`;
    case "CANDIDATE_EVALUATED":
      return `${ev.candidates?.length ?? 0} link${ev.candidates?.length === 1 ? "" : "s"} ${ev.decision === "dropped" ? "skipped as off-topic" : "followed without the LLM"}`;
    case "NODE_SCORED_DETAIL":
      return `${ev.node_id?.slice(0, 6)}… priority ${fmtNum(ev.priority)}`;
    case "SUBSYSTEM_STATUS":
      return `${ev.entry?.subsystem} ${ev.entry?.state}`;
    case "SETTINGS_CHANGED":
      return (ev.changes ?? []).map(settingChangeText).join(", ");
    case "NODE_ERROR":
      return `${ev.stage}: ${ev.error_message}`;
    default:
      return "";
  }
}

function fmtNum(n) {
  return typeof n === "number" ? formatDecimal(n, 2) : MISSING;
}

// ── V2 additions ─────────────────────────────────────────────────────────────

export function shortId(id, len = 8) {
  if (!id) return "—";
  return String(id).length > len ? `${String(id).slice(0, len)}…` : String(id);
}

export function hostnameOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url || "";
  }
}

/** The path of an address as a reader writes it: "/Université", not "/Universit%C3%A9". */
export function pathOf(url) {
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
export function hasScore(value) {
  return value != null && value !== "" && !Number.isNaN(value);
}
