/** Reading a stored record: its cells are strings, some of them JSON. */
import { MISSING, formatCount, formatDateTime } from "../../shared/lib";

/** One extracted page: the columns every table has, and one for each field of its blueprint. */
export type StoredRecord = Record<string, unknown>;

// The columns the entry shows by itself, so they are no fields.
const CORE = new Set(["id", "crawl_id", "url", "created_at", "title", "llm_score"]);
const SHORTEST_PROSE = 80;

export const fieldsOf = (records: StoredRecord[]) => Object.keys(records[0] ?? {}).filter((name) => !CORE.has(name));

export const fieldName = (key: string) => key.replace(/_/g, " ");

/** A cell as text; empty when it holds nothing to show. */
export function textOf(cell: unknown): string {
  if (typeof cell === "string") return cell;
  return typeof cell === "number" || typeof cell === "boolean" ? String(cell) : "";
}

/** A stored time in the reader's words. A value that is not a date is shown as it came. */
export function savedAt(iso: string): string {
  const shown = formatDateTime(iso);
  return shown === MISSING ? iso : shown;
}

/** The value a cell holds as JSON; undefined when it holds plain text. */
export function parsedCell(cell: unknown): unknown {
  if (typeof cell !== "string") return cell ?? undefined;
  try {
    return JSON.parse(cell);
  } catch {
    return undefined;
  }
}

function listIn(cell: unknown): unknown[] {
  const value = parsedCell(cell);
  return Array.isArray(value) ? value : [];
}

/** One item of a stored list as text. */
export const itemText = (item: unknown) =>
  typeof item === "object" && item !== null ? JSON.stringify(item) : String(item);

/** First paragraph long enough to read as prose (skips bylines and headers), else the first with any text. */
export function excerptOf(record: StoredRecord): string | null {
  const paragraphs = listIn(record.paragraphs)
    .map((item) => itemText(item).replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return paragraphs.find((text) => text.length > SHORTEST_PROSE) ?? paragraphs[0] ?? null;
}

/** "12 paragraphs · 5 headings": counts for each stored list field. */
export function censusOf(record: StoredRecord, fields: string[]): string {
  return fields
    .flatMap((key) => {
      const { length } = listIn(record[key]);
      if (length === 0) return [];
      const name = fieldName(key);
      const one = name === "categories" ? "category" : name.replace(/s$/, "");
      return [`${formatCount(length)} ${length === 1 ? one : name}`];
    })
    .join(" · ");
}
