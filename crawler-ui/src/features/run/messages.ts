/** The words of the Run page and of its settings for one run. */
import { formatCount, plural } from "../../shared/lib";

export const runMessages = {
  title: "Run a crawl",
  lead: "Pick a blueprint, then start. The graph fills in as pages are scored and fetched.",
  runningLead: "A crawl is running. Watch it on the graph, or stop it here.",
  blueprint: "Blueprint",
  noBlueprints: "No blueprints found",
  start: "Start crawl",
  starting: "Starting…",
  stop: "Stop crawl",
  started: (name: string) => `Started "${name}".`,
  stopped: "Crawl stopped.",
  nothingToStop: "No active crawl.",
  unreachable: (reason: string) => `${reason} Check that it is running (make dev-backend), then try again.`,
} as const;

export const sessionMessages = {
  title: "This session",
  liveTitle: "This session, live",
  discovered: "Pages discovered",
  elapsed: "Elapsed",
  errors: "Errors",
  status: "Status",
  endedBecause: "Ended because",
  detail: "Detail",
} as const;

export const previewMessages = {
  title: "What this will run",
  noTopic: "No target topic set.",
  llm: "LLM",
  strategy: "Scoring strategy",
  priorityStrategy: "Priority strategy",
  stopsAfter: "Stops after",
  pages: (count: number) => `${formatCount(count)} ${plural(count, "page", "pages")}`,
  calls: "LLM calls (estimate)",
  callsUpTo: (count: number) => `up to ${formatCount(count)}`,
  callsPending: "…",
  callsNote: "From the example page, at this run's settings.",
  callsCapped: "Capped by the per-crawl call limit.",
  maxDepth: "Maximum depth",
  links: (count: number) => `${formatCount(count)} ${plural(count, "link", "links")} from a seed`,
  seedDomains: "Seed domains",
  fields: "Extraction fields",
} as const;

const settings = (count: number) => `${formatCount(count)} ${plural(count, "setting", "settings")}`;

export const overrideMessages = {
  region: "Settings for this run",
  toggle: (open: boolean, changed: number) =>
    `${open ? "Hide" : "Override"} settings for this run${changed > 0 ? ` (${formatCount(changed)} changed)` : ""}`,
  scope: "Changes here apply to this run only. Edit the saved defaults on the Configuration page.",
  loadFailed: (reason: string) => `The settings could not be loaded: ${reason}`,
  retry: "Try again",
  search: "Search run settings",
  searchExample: "e.g. workers",
  section: "Section",
  allSections: "All sections",
  advanced: "Advanced",
  clear: "Clear overrides",
  overridden: (count: number) => `${settings(count)} overridden for this run. Clearing puts these back:`,
  blueprintWins: (strategy: string) => `The blueprint chooses "${strategy}", which wins over this setting.`,
  changedLabel: "this run",
  changedHint: (saved: string) => `Set for this run only. It wins over the saved value: ${saved}.`,
} as const;
