/** Reading a stored record: its cells are strings, some of them JSON. */
import { MISSING, formatCount, formatDateTime } from "../../shared/lib";

export const plural = (n, one, many) => `${formatCount(n)} ${n === 1 ? one : many}`;

// A value that is not a date is shown as it came, so the reader still sees it.
export const when = (iso) => {
  const shown = formatDateTime(iso);
  return shown === MISSING ? iso || "" : shown;
};

export function tryParse(raw) {
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Parsed array for a stored cell, or null when it is not a JSON array. */
const asArray = (raw) => {
  const v = tryParse(raw);
  return Array.isArray(v) ? v : null;
};

/** First paragraph long enough to read as prose (skips bylines and headers). */
export function excerptOf(row) {
  const paras = asArray(row.paragraphs);
  if (!paras) return null;
  const best = paras.map(String).find((p) => p.replace(/\s+/g, " ").trim().length > 80);
  const s = (best ?? paras.map(String).find((p) => p.trim()) ?? "").replace(/\s+/g, " ").trim();
  return s || null;
}

/** "12 paragraphs · 5 headings": counts for each stored list field. */
export function censusOf(row, fields) {
  return fields
    .map((f) => [f, asArray(row[f])])
    .filter(([, arr]) => arr && arr.length)
    .map(([f, arr]) => {
      const name = f.replace(/_/g, " ");
      const one = name === "categories" ? "category" : name.replace(/s$/, "");
      return `${formatCount(arr.length)} ${arr.length === 1 ? one : name}`;
    })
    .join(" · ");
}
