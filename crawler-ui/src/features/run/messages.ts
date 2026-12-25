/** The words of the Run page and of its settings for one run. */
import { formatCount, formatDuration, plural } from "../../shared/lib";
import type { CrawlLimit } from "./api";

const MS_PER_SECOND = 1000;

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

const LIMITS: Readonly<Record<CrawlLimit["name"], { label: string; show: (value: number) => string }>> = {
  max_nodes: { label: "Pages", show: formatCount },
  max_depth: { label: "Links away from a seed page", show: formatCount },
  max_duration: { label: "Time", show: (seconds) => formatDuration(seconds * MS_PER_SECOND) },
};

export const warningMessages = {
  region: "Before you start",
  large: "This crawl may go further than the safe defaults. To make it smaller, edit its blueprint.",
  limit: ({ name, value, safe_value: safe }: CrawlLimit) => {
    const { label, show } = LIMITS[name];
    return `${label}: up to ${show(value)} (safe default ${show(safe)})`;
  },
  overCap: (expected: number, cap: number) =>
    `It could use about ${formatCount(expected)} LLM calls, and a crawl may make ${formatCount(cap)}. ` +
    "Links found after that are scored without the LLM.",
  noCap: (expected: number) => `It could use about ${formatCount(expected)} LLM calls, and no limit is set.`,
} as const;

export const answerMessages = {
  title: "LLM answers",
  recorded: (count: number) =>
    `This run recorded ${formatCount(count)} ${plural(count, "answer", "answers")}. A changed setting can lead to ` +
    "other pages or other groups of links, and those have no recorded answer.",
  choices: {
    ask_model: { label: "Ask the model again", note: "Every LLM call is made and paid for as usual." },
    recorded: {
      label: "Use the recorded answers only",
      note: "No LLM call is made. Links the run has no answer about are ranked without the LLM.",
    },
    recorded_then_model: {
      label: "Use the recorded answers, and ask the model for the rest",
      note: "Only prompts the run never sent cost a call.",
    },
  },
} as const;

export const repeatMessages = {
  note: (name: string, started: string, seed: number | null) =>
    `Repeats ${name}, started ${started}, with its own blueprint${seed === null ? "" : ` and random seed ${String(seed)}`}. ` +
    "Its settings that differ from the saved ones are listed below. Change what you want before you start.",
  drop: "Choose a blueprint instead",
} as const;

export const callMessages = {
  uncapped: (used: number) => `LLM calls so far: ${formatCount(used)}. No cap is set.`,
  capped: (used: number, cap: number) => `LLM calls: ${formatCount(used)} of ${formatCount(cap)}.`,
  refused: (count: number) =>
    `${formatCount(count)} ${plural(count, "call was", "calls were")} refused once the cap was reached; ` +
    "those links were scored on NLP alone.",
} as const;

export const inUseMessages = {
  none: "Every setting is at its built-in default.",
  differ: (count: number) =>
    `${count === 1 ? "One setting differs" : `${formatCount(count)} settings differ`} from the built-in defaults`,
  setting: (label: string, value: string, isSaved: boolean, standard: string) =>
    `${label}: ${value} (${isSaved ? "saved" : "this run"}, default ${standard})`,
} as const;
