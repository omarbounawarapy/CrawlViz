import type {
  CandidateEvaluatedMsg,
  CrawlMessage,
  NodeRecord,
  NodeStateChangedMsg,
  SettingChange,
} from "../../../../docs/crawl_messages";
import { formatCount, formatScore, pageName, plural } from "../../shared/lib";
import { stateWord, stopReasonWords } from "../../utils/formatters";

/** What the app adds to the log when a crawl ended without saying so. */
interface CrawlEndedNote {
  type: "__CRAWL_ENDED";
  crawl_state: string | null;
}

/** An event as the log keeps it: a message of the crawl or a note of the app, and when it came. */
export type LoggedEvent = (CrawlMessage | CrawlEndedNote) & { _receivedAt: number };

const counted = (count: number, one: string, other: string) => `${formatCount(count)} ${plural(count, one, other)}`;

const withUnit = (value: number, unit: string) => (unit ? `${String(value)} ${unit}` : String(value));

/** One changed setting: "Fetch min delay 1 s → 3 s", or "Score workers 2 → 4". */
function settingChange({ path, old, new: now, unit }: SettingChange): string {
  const words = path.replace(/^pipelines\./, "").replace(/[._]/g, " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} ${withUnit(old, unit)} → ${withUnit(now, unit)}`;
}

function crawlEnded(crawlState: string | null): string {
  if (crawlState === "failed") return "the crawl failed";
  return crawlState === "idle" ? "cut off when the backend restarted" : "";
}

const stateChange = ({ state }: NodeStateChangedMsg) => `is now ${stateWord(state) ?? state.toLowerCase()}`;

const linksDecided = ({ candidates, decision }: CandidateEvaluatedMsg) =>
  `${counted(candidates.length, "link", "links")} ${decision === "dropped" ? "skipped as off-topic" : "followed without the LLM"}`;

/** The pages the log knows, by id. */
export function pageNames(eventLog: readonly LoggedEvent[]): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  const add = ({ node_id, url }: NodeRecord) => names.set(node_id, pageName(url));
  for (const event of eventLog) {
    if (event.type === "NODE_ADDED") add(event.node);
    else if (event.type === "SNAPSHOT_FULL") event.nodes.forEach(add);
  }
  return names;
}

/** What happened, in a few words; `names` gives each page's name by its id. */
export function eventSummary(event: LoggedEvent, names: ReadonlyMap<string, string>): string {
  const page = (id: string) => names.get(id) ?? `page ${id}`;
  switch (event.type) {
    case "SNAPSHOT_FULL":
      return counted(event.nodes.length, "page", "pages");
    case "NODE_ADDED":
      return pageName(event.node.url);
    case "NODE_STATE_CHANGED":
      return `${page(event.node_id)} ${stateChange(event)}`;
    case "NODE_EXPANDED":
      return `${page(event.parent_id)} opened ${counted(event.children_count, "link", "links")}`;
    case "NODE_SCORED_DETAIL":
      return `${page(event.node_id)}, priority ${formatScore("priority", event.priority)}`;
    case "CANDIDATE_EVALUATED":
      return linksDecided(event);
    case "PIPELINE_EVENT":
      return `${event.stage} ${event.phase}${event.detail ? `: ${event.detail}` : ""}`;
    case "SUBSYSTEM_STATUS":
      return `${event.entry.subsystem} ${event.entry.state}`;
    case "SETTINGS_CHANGED":
      return event.changes.map(settingChange).join(", ");
    case "NODE_ERROR":
      return `${event.stage}: ${event.error_message}`;
    case "CRAWL_STOPPED":
      return event.reason ? stopReasonWords(event.reason) : "";
    case "__CRAWL_ENDED":
      return crawlEnded(event.crawl_state);
    default:
      return ""; // a type this build does not know
  }
}
