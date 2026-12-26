/** What a preset, a goal or a draft changes, in the words the page uses. */
import { changeMessages as copy } from "./messages";
import { STAGE_NAMES } from "./pipelineNames";
import { humanize, type SettingField } from "./settingsFields";
import { getIn, isFreeMap, isValues, sameValue, type SettingsValues } from "./settingsValues";

export interface SettingChange {
  path: string;
  /** Its whole place on the page: "Pipelines › Fetch › Workers". */
  label: string;
  /** Its place inside its section: "Fetch › Workers". */
  name: string;
  from: unknown;
  to: unknown;
  fromText: string;
  toText: string;
}

const NLP_BIAS = "priority.nlp_bias";
const LLM_BIAS = "priority.llm_bias";
const EVEN_SHARE = 50;
const SEPARATOR = " › ";

/** Leaf [path, value] pairs of a part of the settings; a map with names people chose is one leaf. */
export function flatten(values: SettingsValues, prefix = ""): [string, unknown][] {
  return Object.entries(values).flatMap(([key, value]): [string, unknown][] => {
    const path = prefix ? `${prefix}.${key}` : key;
    return isValues(value) && !isFreeMap(path) ? flatten(value, path) : [[path, value]];
  });
}

const mapText = (map: SettingsValues) =>
  Object.entries(map)
    .map(([name, value]) => `${name}: ${shown(value)}`)
    .join(", ") || copy.none;

export function shown(value: unknown): string {
  if (value === null || value === undefined) return copy.noLimit;
  if (typeof value === "boolean") return value ? copy.on : copy.off;
  if (isValues(value)) return mapText(value);
  return typeof value === "string" ? value : JSON.stringify(value);
}

// A 0-1 slider with no unit is a fraction: people read it as a percentage, as the control draws it.
const isFraction = ({ widget, minimum, maximum, unit }: SettingField) =>
  widget === "slider" && minimum === 0 && maximum === 1 && !unit;

/** A value as the page shows it: fractions as percentages, everything else as `shown` does. */
const valueText = (value: unknown, field: SettingField | undefined) =>
  field && isFraction(field) && typeof value === "number" ? copy.percent(Math.round(value * 100)) : shown(value);

/**
 * Extra headers by name only: a value can be a password or a key, and the changes are exported
 * and shown away from the field. A header whose value differs from the one in `before` says so.
 */
const headersText = (headers: unknown, before: unknown) =>
  Object.entries(isValues(headers) ? headers : {})
    .map(([name, value]) => {
      const old = isValues(before) ? before[name] : undefined;
      return old === undefined || sameValue(old, value) ? copy.hiddenHeader(name) : copy.changedHeader(name);
    })
    .join(", ") || copy.none;

/** The parts of a path as the page names them: a pipeline's key reads as its stage name. */
const partNames = (path: string) =>
  path.split(".").map((part, index, all) => {
    const isStage = all[0] === "pipelines" && index === 1;
    return (isStage ? STAGE_NAMES[part] : undefined) ?? humanize(part);
  });

function changeOf(path: string, from: unknown, to: unknown, field: SettingField | undefined): SettingChange {
  const names = partNames(path);
  const label = names.join(SEPARATOR);
  return {
    path,
    label,
    name: names.slice(1).join(SEPARATOR) || label,
    from,
    to,
    fromText: isFreeMap(path) ? headersText(from, null) : valueText(from, field),
    toText: isFreeMap(path) ? headersText(to, from) : valueText(to, field),
  };
}

/** The LLM's part of a priority, in percent, from the two weights. */
export function llmShareOf(nlpBias: unknown, llmBias: unknown): number {
  const total = Number(nlpBias) + Number(llmBias);
  return total > 0 ? Math.round((Number(llmBias) / total) * 100) : EVEN_SHARE;
}

const llmShare = (values: SettingsValues) => llmShareOf(getIn(values, NLP_BIAS), getIn(values, LLM_BIAS));

// The NLP and LLM biases are one slider on the page ("NLP 60 % · LLM 40 %"), so a change to
// either one is shown as that slider moving, not as two raw weights.
function mergeShares(changes: SettingChange[], current: SettingsValues, values: SettingsValues): SettingChange[] {
  if (getIn(values, NLP_BIAS) === undefined || getIn(values, LLM_BIAS) === undefined) return changes;
  const rest = changes.filter(({ path }) => path !== NLP_BIAS && path !== LLM_BIAS);
  const before = llmShare(current);
  const after = llmShare(values);
  if (before === after) return rest;
  const from = copy.shares(before);
  const to = copy.shares(after);
  const names = { label: copy.sharesLabel, name: copy.sharesName };
  return [...rest, { path: NLP_BIAS, ...names, from, to, fromText: from, toText: to }];
}

/**
 * What applying `values` would change against `current`. `fields` (the schema's editable
 * settings) say how a value reads, for example a fraction as a percentage.
 */
export function presetChanges(
  values: SettingsValues,
  current: SettingsValues,
  fields: SettingField[] = [],
): SettingChange[] {
  const byPath = new Map(fields.map((field) => [field.path, field]));
  const changes = flatten(values)
    .filter(([path, to]) => !sameValue(getIn(current, path), to))
    .map(([path, to]) => changeOf(path, getIn(current, path), to, byPath.get(path)));
  return mergeShares(changes, current, values);
}

const sectionOf = ({ path }: SettingChange) => {
  const [top = "", ...rest] = path.split(".");
  return rest.length > 0 ? humanize(top) : copy.topLevel;
};

/** Markdown for a methods section: every setting that differs from the built-in defaults, by section. */
export function changesMarkdown(
  current: SettingsValues,
  defaults: SettingsValues,
  when: string,
  fields: SettingField[] = [],
): string {
  const changes = presetChanges(current, defaults, fields);
  const sections = [...new Set(changes.map(sectionOf))];
  const lines = sections.flatMap((section) => [
    "",
    `## ${section}`,
    "",
    ...changes
      .filter((change) => sectionOf(change) === section)
      .map(({ name, fromText, toText }) => `- ${copy.changed(name, fromText, toText)}`),
  ]);
  const body = changes.length === 0 ? ["", copy.reportNone] : lines;
  return [`# ${copy.reportTitle}`, "", copy.reportCount(when, changes.length), ...body, ""].join("\n");
}
