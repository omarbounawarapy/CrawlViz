import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MISSING,
  formatCost,
  formatCount,
  formatDateTime,
  formatDecimal,
  formatDuration,
  formatEventTime,
  formatPercent,
  formatRelativeTime,
  formatScore,
  formatTokens,
  plural,
} from "./format";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("format in English", () => {
  it("groups counts and fixes decimals", () => {
    expect(formatCount(1234)).toBe("1,234");
    expect(formatDecimal(0.4242, 2)).toBe("0.42");
    expect(formatPercent(0.123, 1)).toBe("12.3%");
  });

  it("keeps durations short", () => {
    expect(formatDuration(340)).toBe("340ms");
    expect(formatDuration(1200)).toBe("1.2s");
    expect(formatDuration(124_000)).toBe("2m 04s");
    expect(formatDuration(119_700)).toBe("2m 00s");
    expect(formatDuration(3_600_000)).toBe("1h 00m");
    expect(formatDuration(11_100_000)).toBe("3h 05m");
    expect(formatDuration(900_000_000)).toBe("10d 10h");
  });

  it("shows the event time of day in the reader's time zone, like every other time", () => {
    expect(formatEventTime(new Date(2026, 11, 11, 14, 3, 7, 120).getTime())).toBe("14:03:07.120");
    expect(formatEventTime(null)).toBe("");
  });

  it("says how long ago", () => {
    const now = Date.UTC(2026, 11, 11, 12);
    expect(formatRelativeTime(now - 3 * 60_000, now)).toBe("3 minutes ago");
    expect(formatRelativeTime(now + 2 * 3_600_000, now)).toBe("in 2 hours");
  });

  it("names tokens and labels cost as an estimate", () => {
    expect(formatTokens(1)).toBe("1 token");
    expect(formatTokens(2048)).toBe("2,048 tokens");
    expect(formatCost(0.0123)).toBe("$0.0123 (estimate)");
  });

  it("puts every score kind on the 0 to 100 scale", () => {
    expect(formatScore("nlp", 0.42)).toBe("42");
    expect(formatScore("llm", 73)).toBe("73");
    expect(formatScore("priority", 1.4)).toBe("100");
  });

  it("shows a date and time in the reader's own time zone", () => {
    const shown = formatDateTime("2026-10-01T10:00:00Z");
    expect(shown).toMatch(/2026/);
    expect(shown).toMatch(/Oct/);
    expect(formatDateTime("not a date")).toBe(MISSING);
    expect(formatDateTime(null)).toBe(MISSING);
  });

  it("shows a missing value as a dash", () => {
    for (const shown of [formatCount(null), formatPercent(Number.NaN), formatScore("nlp", undefined)]) {
      expect(shown).toBe(MISSING);
    }
  });

  it("picks the plural form", () => {
    expect([plural(1, "link", "links"), plural(3, "link", "links")]).toEqual(["link", "links"]);
  });
});

describe("format in French", () => {
  it("follows the browser locale", () => {
    vi.stubGlobal("navigator", { language: "fr-FR" });
    expect(formatCount(1234)).toMatch(/^1\s234$/u);
    expect(formatDecimal(0.5, 1)).toBe("0,5");
  });
});
