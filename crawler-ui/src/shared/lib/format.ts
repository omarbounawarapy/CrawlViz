/**
 * The one place that formats numbers, durations, times and scores for people.
 *
 * Numbers follow the browser's locale ("1,234" in English, "1 234" in French) through `Intl`,
 * with one formatter cached per locale and shape. The copy is English. Nothing outside this
 * file calls `Intl`, `toFixed` or `toLocaleString`. A missing value is shown as an
 * em dash, `MISSING`.
 */
import scoreScales from "./scoreScales.json";

export const MISSING = "—";

const FALLBACK_LOCALE = "en";
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const PERCENT = 100;

/** The browser's locale, or English when there is none. */
export function currentLocale(): string {
  return (typeof navigator !== "undefined" && navigator.language) || FALLBACK_LOCALE;
}

const numberFormats = new Map<string, Intl.NumberFormat>();

function numberFormat(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const locale = currentLocale();
  const cacheKey = `${locale}|${JSON.stringify(options)}`;
  let format = numberFormats.get(cacheKey);
  if (!format) {
    format = new Intl.NumberFormat(locale, options);
    numberFormats.set(cacheKey, format);
  }
  return format;
}

const pluralRules = new Map<string, Intl.PluralRules>();

/** `one` or `other`, chosen by the locale's plural rule for `count`. */
export function plural(count: number, one: string, other: string): string {
  const locale = currentLocale();
  let rules = pluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale);
    pluralRules.set(locale, rules);
  }
  return rules.select(count) === "one" ? one : other;
}

function isMissing(value: number | null | undefined): value is null | undefined {
  return value == null || Number.isNaN(value);
}

/** A whole count with the locale's grouping: "1,234". */
export function formatCount(value: number | null | undefined): string {
  return isMissing(value) ? MISSING : numberFormat({ maximumFractionDigits: 0 }).format(value);
}

/** A number with exactly `digits` decimals: "0.42". */
export function formatDecimal(value: number | null | undefined, digits: number): string {
  if (isMissing(value)) return MISSING;
  return numberFormat({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

/** A number rounded to at most `digits` decimals, without trailing zeros: 0.30 is "0.3". */
export function formatRounded(value: number, digits: number): string {
  return numberFormat({ maximumFractionDigits: digits }).format(value);
}

/** A fraction from 0 to 1 as a percentage: 0.123 with one digit is "12.3%". */
export function formatPercent(fraction: number | null | undefined, digits = 0): string {
  if (isMissing(fraction)) return MISSING;
  return numberFormat({
    style: "percent",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(fraction);
}

const twoDigits = (value: number): string => String(value).padStart(2, "0");

/** A short, fixed form: "340ms", "1.2s", "2m 04s", "3h 05m", "10d 10h". */
export function formatDuration(ms: number | null | undefined): string {
  if (isMissing(ms)) return MISSING;
  if (ms < MS_PER_SECOND) return `${formatCount(Math.round(ms))}ms`;
  const totalSeconds = ms / MS_PER_SECOND;
  if (totalSeconds < SECONDS_PER_MINUTE) return `${formatDecimal(totalSeconds, 1)}s`;
  const seconds = Math.round(totalSeconds);
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  if (minutes < MINUTES_PER_HOUR) return `${formatCount(minutes)}m ${twoDigits(seconds % SECONDS_PER_MINUTE)}s`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  if (hours < HOURS_PER_DAY) return `${formatCount(hours)}h ${twoDigits(minutes % MINUTES_PER_HOUR)}m`;
  return `${formatCount(Math.floor(hours / HOURS_PER_DAY))}d ${twoDigits(hours % HOURS_PER_DAY)}h`;
}

const dateTimeFormats = new Map<string, Intl.DateTimeFormat>();

/** A date and time for people, in their locale and time zone: "Oct 1, 2026, 12:00 PM". */
export function formatDateTime(value: string | number | Date | null | undefined): string {
  if (value == null || value === "") return MISSING;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return MISSING;
  const locale = currentLocale();
  let format = dateTimeFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    dateTimeFormats.set(locale, format);
  }
  return format.format(date);
}

const clockFormats = new Map<string, Intl.DateTimeFormat>();

/** The time of day with seconds, in the reader's locale and time zone: "2:03:07 PM". */
export function formatClock(value: number | Date): string {
  const locale = currentLocale();
  let format = clockFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { timeStyle: "medium" });
    clockFormats.set(locale, format);
  }
  return format.format(value);
}

const eventTimeFormats = new Map<string, Intl.DateTimeFormat>();

/** The time of day of an event to the millisecond, in the reader's time zone: "14:03:07.120"; empty for none. */
export function formatEventTime(value: number | null | undefined): string {
  if (value == null) return "";
  const locale = currentLocale();
  let format = eventTimeFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      fractionalSecondDigits: 3,
      hourCycle: "h23",
    });
    eventTimeFormats.set(locale, format);
  }
  return format.format(value);
}

const RELATIVE_UNITS: readonly [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
  ["second", 1],
];

const relativeFormats = new Map<string, Intl.RelativeTimeFormat>();

/** How long ago or how far ahead `when` is from `now`: "3 minutes ago", "in 2 hours". */
export function formatRelativeTime(when: number | Date, now: number | Date = Date.now()): string {
  const locale = currentLocale();
  let format = relativeFormats.get(locale);
  if (!format) {
    format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    relativeFormats.set(locale, format);
  }
  const seconds = (Number(when) - Number(now)) / MS_PER_SECOND;
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(seconds) >= size || unit === "second") return format.format(Math.round(seconds / size), unit);
  }
  return format.format(0, "second");
}

/** A token count with its unit, and the limit it counts towards when there is one: "3,400 of 5,000 tokens". */
export function formatTokens(count: number | null | undefined, limit?: number | null): string {
  if (isMissing(count)) return MISSING;
  const used = isMissing(limit) ? "" : `${formatCount(count)} of `;
  const last = isMissing(limit) ? count : limit;
  return `${used}${formatCount(last)} ${plural(last, "token", "tokens")}`;
}

const usd = (amount: number) =>
  numberFormat({ style: "currency", currency: "USD", maximumSignificantDigits: 3 }).format(amount);

/** An estimated cost in US dollars, always labelled as one: "$0.0123 (estimate)", "$0.0123 of $0.25 (estimate)". */
export function formatCost(amount: number | null | undefined, limit?: number | null): string {
  if (isMissing(amount)) return MISSING;
  return `${usd(amount)}${isMissing(limit) ? "" : ` of ${usd(limit)}`} (estimate)`;
}

/**
 * What takes each score kind to the 0 to 100 display scale: the table of
 * `crawlviz.scoring.display_scale`. A backend test fails when the two differ.
 */
export interface ScoreScales {
  nlp: number;
  llm: number;
  priority: number;
}

export const SCORE_SCALES: ScoreScales = scoreScales;

export type ScoreKind = keyof ScoreScales;

/** A score on the 0 to 100 display scale, as a whole number: an NLP score of 0.42 is "42". */
export function formatScore(kind: ScoreKind, raw: number | null | undefined): string {
  if (isMissing(raw)) return MISSING;
  const shown = Math.max(0, Math.min(PERCENT, raw * SCORE_SCALES[kind]));
  return formatCount(shown);
}
