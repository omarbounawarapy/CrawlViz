// Number, time and duration formats live in shared/lib/format.ts; these names stay until
// each caller imports from there.
import { MISSING, formatDecimal, formatTimestamp } from "../shared/lib";

export { formatDuration, formatPercent } from "../shared/lib";

export const formatTs = formatTimestamp;

const STATE_WORD = {
  CREATED: "found",
  FETCHED: "fetched",
  FILTERED: "filtered",
  SCORED: "scored",
  EXPANDED: "expanded",
  ERROR: "failed",
  FAILED: "failed",
};

export function eventSummary(ev) {
  switch (ev.type) {
    case "NODE_ADDED":
      return ev.node?.url?.split("/").pop() || ev.node?.node_id;
    case "NODE_STATE_CHANGED":
      return `${ev.node_id?.slice(0, 6)}… is now ${STATE_WORD[ev.state] ?? String(ev.state).toLowerCase()}`;
    case "NODE_EXPANDED":
      return `${ev.parent_id?.slice(0, 6)}… opened ${ev.children_count} ${ev.children_count === 1 ? "link" : "links"}`;
    case "SNAPSHOT_FULL":
      return `${ev.nodes?.length ?? 0} nodes`;
    case "CRAWL_STOPPED":
      return ev.reason;
    // V2 additions
    case "PIPELINE_EVENT":
      return `${ev.stage} ${ev.phase}${ev.detail ? ": " + ev.detail : ""}`;
    case "CANDIDATE_EVALUATED":
      return `${ev.candidates?.length ?? 0} link${ev.candidates?.length === 1 ? "" : "s"} ${ev.decision === "dropped" ? "skipped as off-topic" : "followed without the LLM"}`;
    case "NODE_SCORED_DETAIL":
      return `${ev.node_id?.slice(0, 6)}… priority ${fmtNum(ev.priority)}`;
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

export function pathOf(url) {
  try {
    const u = new URL(url);
    return `${u.pathname}${u.search}` || "/";
  } catch {
    return url || "";
  }
}

/** Whether a score field holds a score. A score of 0 is a score; null, undefined, "" and NaN are not. */
export function hasScore(value) {
  return value != null && value !== "" && !Number.isNaN(value);
}
