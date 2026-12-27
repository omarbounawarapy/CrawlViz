/** The words of the settings. */
import { formatCount, formatRounded, plural } from "../../shared/lib";

export const fieldMessages = {
  required: "Required",
  notNumber: "Must be a number",
  notWhole: "Must be a whole number",
  above: (minimum: number) => `More than ${String(minimum)}`,
  atLeast: (minimum: number) => `At least ${String(minimum)}`,
  atMost: (maximum: number) => `At most ${String(maximum)}`,
  glossaryGap: "the glossary",
  pairsGap: "range pairs",
  effectsGap: "effect lines",
} as const;

export const draftMessages = {
  saved: "Saved. New values apply from the next crawl.",
  savedLive: "Saved and applied to the running crawl.",
  undone: "Undone. The saved settings are as they were before.",
  sectionReset: (section: string) => `${section} set to defaults. Save to apply.`,
  allReset: "All settings reset to the built-in defaults.",
} as const;

export const changeMessages = {
  noLimit: "no limit",
  none: "none",
  hiddenHeader: (name: string) => `${name} (value hidden)`,
  changedHeader: (name: string) => `${name} (new value, hidden)`,
  on: "on",
  off: "off",
  percent: (share: number) => `${String(share)} %`,
  sharesName: "NLP and LLM share of priority",
  sharesLabel: "Priority › NLP and LLM share",
  shares: (llm: number) => `NLP ${String(100 - llm)} % · LLM ${String(llm)} %`,
  reportTitle: "Settings changed from defaults",
  reportCount: (when: string, count: number) =>
    `${when}. ${count === 1 ? "One setting differs" : `${formatCount(count)} ${plural(count, "setting", "settings")} differ`} from the built-in defaults.`,
  reportNone: "No setting differs from the built-in defaults.",
  topLevel: "Top level",
  changed: (name: string, from: string, to: string) => `${name}: default ${from}, changed to ${to}`,
} as const;

export const toolbarMessages = {
  search: "Search settings",
  searchExample: "e.g. user agent",
  matches: (count: number) => `${formatCount(count)} ${plural(count, "setting matches", "settings match")}`,
  advanced: "Advanced",
  unsavedIn: (sections: string) => `Unsaved in ${sections}. Changes in every section are saved together.`,
  revert: "Revert",
  applyLive: "Apply live",
  save: (saving: boolean, dirty: boolean) => {
    if (saving) return "Saving…";
    return dirty ? "Save changes" : "Saved";
  },
} as const;

export const goalMessages = {
  title: "Start here",
  lead: "Pick what you want the crawl to do. Each card lists the settings it changes against your draft. Nothing is saved until you press Save changes.",
  loading: "Loading the starting points…",
  loadFailed: (reason: string) => `The starting points could not be loaded: ${reason}`,
  retry: "Try again",
  none: "No starting points are available.",
  matches: "Your draft already matches this.",
  apply: "Apply to draft",
  toggleChanges: (open: boolean, count: number) =>
    `${open ? "Hide" : "Show"} the ${formatCount(count)} ${plural(count, "setting", "settings")} it changes`,
} as const;

export const suggestionMessages = {
  list: "Suggestions",
  dismiss: "Dismiss",
  fast: (delay: number, workers: number) =>
    `A pause of ${String(delay)}s with ${String(workers)} request workers is fast enough to draw 429 responses from small sites.`,
  fastFix: "Set the pause to 1 s",
  robots: "Many sites block crawlers that ignore robots.txt, and doing so often breaks their terms.",
  robotsFix: "Honor robots.txt",
  noSaving: "Every confident link still goes to the LLM, so the cascade saves no model calls on the high bucket.",
  noSavingFix: "Send half",
  unbounded: (workers: number, stages: string) =>
    `No queue limit with ${String(workers)} or more workers (${stages}) can let memory grow on a large crawl.`,
} as const;

export const controlMessages = {
  on: "On",
  off: "Off",
  noLimit: "No limit",
  noLimitFor: (label: string) => `${label}: No limit`,
  decrease: (label: string) => `Decrease ${label}`,
  increase: (label: string) => `Increase ${label}`,
  inPercent: (label: string) => `${label} (percent)`,
  percentSpoken: (percent: number) => `${String(percent)} percent`,
  withUnit: (value: number, unit: string) => `${String(value)} ${unit}`,
  headerWords: { keyLabel: "Header", valueLabel: "Value" },
  mapWords: { keyLabel: "Name", valueLabel: "Value" },
  weightWords: { keyLabel: "Feature", valueLabel: "Weight" },
  newName: (keyLabel: string) => `New ${keyLabel.toLowerCase()}`,
  addName: (keyLabel: string) => `Add ${keyLabel.toLowerCase()}`,
  add: "Add",
  removeName: (name: string) => `Remove ${name}`,
  remove: "Remove",
  valueFor: (valueLabel: string, name: string) => `${valueLabel} for ${name}`,
  sum: (total: number, zeroLeavesOut: boolean) =>
    `Sum ${formatRounded(total, 3)}.${zeroLeavesOut ? " A weight of 0 leaves its feature out." : ""}`,
} as const;

export const editorMessages = {
  unsaved: "unsaved",
  unsavedHint: (saved: string) => `Not saved yet. Crawls still use the saved value: ${saved}.`,
  saved: "saved",
  savedHint: (builtIn: string) => `Saved on the Configuration page. The built-in default is ${builtIn}.`,
  isDefault: "default",
  valueJoin: " and ",
  live: "live",
  liveHint: "Can be changed while a crawl runs",
  advanced: "advanced",
  notUsed: "Not used with the current settings.",
  effect: "Effect:",
  reset: "Reset to default",
  resetSection: "Reset section",
  openSection: "Open section",
  otherSettings: "Other settings",
  noMatch: (query: string) => `No setting matches “${query}”.`,
  allAdvanced: (section: string) => `Every setting in ${section} is advanced. Turn on Advanced to see them.`,
  nothing: "Nothing to show in this section.",
  pairTitle: (low: string, high: string) => `${low} and ${high.toLowerCase()}`,
  percentileScale: "Measured against the page's own links: 0 % is its weakest link, 100 % its strongest.",
  splitTitle: "NLP and LLM share of the priority",
  splitDescription:
    "How much a link's priority comes from the cheap NLP score and how much from the LLM's judgement. The two always add up to 100 %.",
  splitSpoken: (llm: number) => `${String(100 - llm)} percent NLP, ${String(llm)} percent LLM`,
  pureNlp: "Pure NLP",
  pureLlm: "Pure LLM",
  pipelinesTable: "Pipelines settings table",
  pipeline: "Pipeline",
  cellName: (stage: string, title: string) => `${stage} ${title.toLowerCase()}`,
} as const;

export const pageMessages = {
  title: "Configuration",
  lead: "Every setting the crawler reads. Changes save to the backend and apply from the next crawl. Settings marked live can also change a crawl in progress.",
  loadFailed: (reason: string) => `The settings could not be loaded. ${reason}`,
  retry: "Try again",
  loading: "Loading configuration…",
  olderServer: (gaps: string[]) =>
    `The API server is older than this page and is missing ${gaps.join(", ")}. Restart it (make dev-backend) and reload; until then some controls and explanations are missing.`,
  running:
    "A crawl is running. Settings marked live can be applied to it now with Apply live; the rest apply from the next crawl.",
  undo: "Undo",
  resetAll: "Reset every setting to defaults",
  confirmResetAll: "Confirm: reset every setting",
  queueOrder: "Queue order when a blueprint picks no strategy: ",
  queueOrderPlace: ". It is chosen with the cards on the Priority page. ",
  openPriority: "Open Priority",
} as const;
