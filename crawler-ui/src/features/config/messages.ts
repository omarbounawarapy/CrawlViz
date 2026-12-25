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

export const suggestionMessages = {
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
