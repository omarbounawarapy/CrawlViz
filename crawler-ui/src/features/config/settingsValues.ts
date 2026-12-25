/** Settings as nested objects of values, and the patches that change them. */
import type { SettingField } from "./settingsFields";

/** Settings as nested sections of values, the shape `RuntimeConfig` dumps to JSON; also a part of them. */
export type SettingsValues = Record<string, unknown>;

/** An object of values, not a list. */
export const isValues = (value: unknown): value is SettingsValues =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The value at a dotted path; undefined when there is none. */
export function getIn(values: SettingsValues | null | undefined, path: string): unknown {
  let value: unknown = values;
  for (const key of path.split(".")) {
    if (!isValues(value)) return undefined;
    value = value[key];
  }
  return value;
}

/** A copy with the value at a dotted path set. */
export function setIn(values: SettingsValues | null | undefined, path: string, value: unknown): SettingsValues {
  const [head = "", ...rest] = path.split(".");
  const inner = values?.[head];
  return {
    ...values,
    [head]: rest.length > 0 ? setIn(isValues(inner) ? inner : null, rest.join("."), value) : value,
  };
}

/** Whether two values are the same; a missing one equals null. */
export const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// The backend's FREE_MAPS: maps whose names people choose. A patch holds such a map whole, so a
// name it leaves out was taken out.
const FREE_MAPS = new Set(["extra_headers"]);

export const isFreeMap = (path: string): boolean => FREE_MAPS.has(path.split(".").at(-1) ?? "");

/** The settings with a patch merged in, as the backend merges one. */
export function withPatch(settings: SettingsValues, patch: SettingsValues): SettingsValues {
  const merged = { ...settings };
  for (const [key, value] of Object.entries(patch)) {
    const inner = settings[key];
    merged[key] = isValues(value) && isValues(inner) && !isFreeMap(key) ? withPatch(inner, value) : value;
  }
  return merged;
}

/** A patch holding only the settings where `draft` differs from `base`. */
export function buildPatch(fields: SettingField[], draft: SettingsValues, base: SettingsValues): SettingsValues {
  let patch: SettingsValues = {};
  for (const { path } of fields) {
    const value = getIn(draft, path);
    if (!sameValue(value, getIn(base, path))) patch = setIn(patch, path, value ?? null);
  }
  return patch;
}

/** The part of `patch` that can be pushed to a running crawl. */
export function livePatch(fields: SettingField[], patch: SettingsValues): SettingsValues {
  let live: SettingsValues = {};
  for (const { path, apply } of fields) {
    const value = getIn(patch, path);
    if (apply === "live" && value !== undefined) live = setIn(live, path, value);
  }
  return live;
}

export const isEmptyPatch = (patch: SettingsValues): boolean => Object.keys(patch).length === 0;
