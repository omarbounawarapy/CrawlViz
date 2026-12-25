/**
 * Plain-language hints computed from the current draft. Each rule names the section it belongs
 * to and, when it has a safe one-click fix, the values to set.
 */
import { crawlSettings, type CrawlSettings } from "./crawlSettings";
import { suggestionMessages as copy } from "./messages";
import type { SettingsValues } from "./settingsValues";

export interface SuggestionFix {
  label: string;
  /** [path, value] of each setting it changes. */
  set: [string, unknown][];
}

export interface Suggestion {
  id: string;
  section: string;
  text: string;
  fix?: SuggestionFix;
}

interface Rule {
  id: string;
  section: string;
  /** The hint, or null when it does not apply. */
  textFor: (settings: CrawlSettings) => string | null;
  fix?: SuggestionFix;
}

const GENTLE_DELAY = 1;
const BUSY_FETCHERS = 4;
const MANY_WORKERS = 16;
const HALF = 0.5;

const RULES: Rule[] = [
  {
    id: "gentle-delay",
    section: "Fetch",
    textFor: ({ fetch, pipelines }) => {
      const workers = pipelines.fetch?.workers ?? 0;
      return fetch.min_delay < GENTLE_DELAY && workers >= BUSY_FETCHERS ? copy.fast(fetch.min_delay, workers) : null;
    },
    fix: { label: copy.fastFix, set: [["fetch.min_delay", GENTLE_DELAY]] },
  },
  {
    id: "ignore-robots",
    section: "Fetch",
    textFor: ({ fetch }) => (fetch.respect_robots ? null : copy.robots),
    fix: { label: copy.robotsFix, set: [["fetch.respect_robots", true]] },
  },
  {
    id: "no-saving",
    section: "Scoring cascade",
    textFor: (settings) => (settings.scoring_cascade.high_score_llm_fraction >= 1 ? copy.noSaving : null),
    fix: { label: copy.noSavingFix, set: [["scoring_cascade.high_score_llm_fraction", HALF]] },
  },
  {
    id: "unbounded-queue",
    section: "Pipelines",
    textFor: ({ pipelines }) => {
      const unbounded = Object.entries(pipelines).filter(
        ([, { max_queue_size, workers }]) => max_queue_size === null && workers >= MANY_WORKERS,
      );
      return unbounded.length > 0 ? copy.unbounded(MANY_WORKERS, unbounded.map(([name]) => name).join(", ")) : null;
    },
  },
];

/** The suggestions that apply to the draft, minus the dismissed ids. */
export function suggest(draft: SettingsValues, dismissed: string[] = []): Suggestion[] {
  const settings = crawlSettings(draft);
  return RULES.filter(({ id }) => !dismissed.includes(id)).flatMap(({ id, section, textFor, fix }) => {
    const text = textFor(settings);
    return text === null ? [] : [{ id, section, text, fix }];
  });
}
