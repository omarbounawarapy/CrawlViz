/**
 * The settings that can be edited, read from the backend's JSON Schema. The schema is the only
 * description of them; nothing here names a setting, except the hints `schemaGaps` looks for.
 */
import { fieldMessages as copy } from "./messages";
import type { SettingsValues } from "./settingsValues";
import { getIn } from "./settingsValues";

/** A value to choose: a word that names itself, or a value with a label. */
export type FieldOption = string | { label: string; value: unknown };

/** One node of the schema: a setting, or an object of them. */
export interface SchemaNode {
  $ref?: string;
  type?: string;
  anyOf?: SchemaNode[];
  properties?: Record<string, SchemaNode>;
  description?: string;
  default?: unknown;
  minimum?: number;
  exclusiveMinimum?: number;
  maximum?: number;
  ui_widget?: string;
  ui_unit?: string;
  ui_effect?: string;
  ui_step?: number;
  ui_pair?: string;
  ui_active_when?: ActiveWhen;
  ui_apply?: string;
  ui_advanced?: boolean;
  ui_options?: FieldOption[];
  ui_section?: string;
}

export interface SettingsSchema {
  properties?: Record<string, SchemaNode>;
  $defs?: Record<string, SchemaNode>;
  ui_sections?: SettingsSection[];
  ui_glossary?: Record<string, string>;
}

/** A part of the page, with its one-sentence purpose. */
export interface SettingsSection {
  name: string;
  help: string;
}

/** The setting beside this one that must hold `value` for this one to count. */
export interface ActiveWhen {
  field: string;
  value: unknown;
}

/** One editable setting, as the schema describes it. */
export interface SettingField {
  /** Where its value is in the settings: "fetch.min_delay". */
  path: string;
  /** The last part of the path. */
  key: string;
  /** The first part of the path. */
  topKey: string;
  /** The object it is in below its top one, so a table can lay it out ("filter" of `pipelines.filter.workers`). */
  group: string | null;
  title: string;
  description: string;
  type?: string;
  nullable: boolean;
  widget: string;
  minimum?: number;
  maximum?: number;
  /** The value must be more than the minimum, not equal to it. */
  aboveMinimum?: boolean;
  unit?: string;
  effect?: string;
  step?: number;
  /** The key of the setting it is drawn with, as the two ends of a range. */
  pair?: string;
  activeWhen?: ActiveWhen;
  /** "live" can change a running crawl; anything else waits for the next one. */
  apply: string;
  advanced: boolean;
  options?: FieldOption[];
  default?: unknown;
  section: string;
}

const NEXT_RUN = "next_run";
const NUMBER_WIDGETS = ["number", "slider", "stepper", "limit", "range"];
const ACRONYMS: Partial<Record<string, string>> = {
  llm: "LLM",
  nlp: "NLP",
  ui: "UI",
  url: "URL",
  api: "API",
  ws: "WS",
  http: "HTTP",
};

/** A key in words: "http_total_timeout" is "HTTP total timeout". */
export function humanize(key: string): string {
  const words = key.replace(/[_-]+/g, " ").trim().toLowerCase().split(/\s+/);
  return words
    .map((word, index) => ACRONYMS[word] ?? (index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word))
    .join(" ");
}

function resolve(schema: SettingsSchema, node: SchemaNode): SchemaNode {
  if (node.$ref === undefined) return node;
  return schema.$defs?.[node.$ref.split("/").at(-1) ?? ""] ?? {};
}

// `int | None` arrives as anyOf [{type: integer}, {type: null}].
function unwrap(schema: SettingsSchema, node: SchemaNode): { node: SchemaNode; nullable: boolean } {
  if (!node.anyOf) return { node: resolve(schema, node), nullable: false };
  const inner = node.anyOf.find(({ type }) => type !== "null") ?? {};
  return {
    node: { ...resolve(schema, inner), ...node, anyOf: undefined },
    nullable: node.anyOf.some(({ type }) => type === "null"),
  };
}

function widgetFor(hinted: SchemaNode, node: SchemaNode): string {
  if (hinted.ui_widget) return hinted.ui_widget;
  if (node.type === "boolean") return "toggle";
  if (node.type === "integer" || node.type === "number") return "number";
  return node.type === "object" ? "headers" : "text";
}

interface Place {
  path: string;
  key: string;
  topKey: string;
  group: string | null;
}

function fieldAt(place: Place, raw: SchemaNode, node: SchemaNode, nullable: boolean): SettingField {
  return {
    ...place,
    title: humanize(place.key),
    description: (raw.description ?? node.description ?? "").replace(/\s*--\s*/g, ". "),
    type: node.type,
    nullable,
    widget: widgetFor(raw, node),
    minimum: node.minimum ?? node.exclusiveMinimum,
    maximum: node.maximum,
    aboveMinimum: node.minimum === undefined && node.exclusiveMinimum !== undefined,
    unit: raw.ui_unit,
    effect: raw.ui_effect,
    step: raw.ui_step,
    pair: raw.ui_pair,
    activeWhen: raw.ui_active_when,
    apply: raw.ui_apply ?? NEXT_RUN,
    advanced: raw.ui_advanced ?? false,
    options: raw.ui_options,
    default: raw.default,
    section: raw.ui_section ?? humanize(place.topKey),
  };
}

/** Every editable setting. Objects that only hold settings (`pipelines.filter.*`) are descended into. */
export function buildFields(schema: SettingsSchema): SettingField[] {
  const fields: SettingField[] = [];
  const walk = (parent: SchemaNode, prefix: string, topKey: string, group: string | null) => {
    for (const [key, raw] of Object.entries(parent.properties ?? {})) {
      const { node, nullable } = unwrap(schema, raw);
      const path = `${prefix}.${key}`;
      if (node.type === "object" && node.properties && !raw.ui_widget) walk(node, path, topKey, key);
      else fields.push(fieldAt({ path, key, topKey, group }, raw, node, nullable));
    }
  };
  for (const [topKey, node] of Object.entries(schema.properties ?? {})) {
    walk(resolve(schema, node), topKey, topKey, null);
  }
  return fields;
}

/** The sections in workflow order. */
export const buildSections = (schema: SettingsSchema): SettingsSection[] =>
  (schema.ui_sections ?? []).map(({ name, help }) => ({ name, help }));

/** Sorts names as `order` has them; those it does not name keep their own order, last. */
const inOrder = (order: string[]) => {
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
  return (a: string, b: string) => rank(a) - rank(b);
};

/** The fields of each section, the sections in the sequence of `order`. */
export function groupBySection(fields: SettingField[], order: string[] = []): [string, SettingField[]][] {
  const sections = new Map<string, SettingField[]>();
  for (const field of fields) {
    const members = sections.get(field.section);
    if (members) members.push(field);
    else sections.set(field.section, [field]);
  }
  const compare = inOrder(order);
  return [...sections].sort(([a], [b]) => compare(a, b));
}

/** The sections holding a changed field: what the save bar says is unsaved, and where. */
export function changedSections(fields: SettingField[], patch: SettingsValues, order: string[] = []): string[] {
  const changed = fields.filter(({ path }) => getIn(patch, path) !== undefined);
  return [...new Set(changed.map(({ section }) => section))].sort(inOrder(order));
}

export const sectionSlug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** The path of the setting called `key` beside `field`. */
const siblingPath = (field: SettingField, key: string) => [...field.path.split(".").slice(0, -1), key].join(".");

/** False while the setting it depends on holds another value (the control is dimmed). */
export const isActive = (field: SettingField, draft: SettingsValues): boolean =>
  !field.activeWhen || getIn(draft, siblingPath(field, field.activeWhen.field)) === field.activeWhen.value;

export interface FieldRange {
  low: SettingField;
  high: SettingField;
}

/**
 * How a field of `list` is drawn when it may be one end of a range: the range for the first of
 * the two, null for the second (drawn with it), undefined for a field that stands alone.
 */
export function rangeOf(field: SettingField, list: SettingField[], widget = "range"): FieldRange | null | undefined {
  if (field.widget !== widget || !field.pair) return undefined;
  const partnerPath = siblingPath(field, field.pair);
  const partner = list.find(({ path }) => path === partnerPath);
  if (!partner) return undefined;
  return list.indexOf(partner) < list.indexOf(field) ? null : { low: field, high: partner };
}

/** A problem the server found with one value. */
export interface ValueProblem {
  path: string;
  message: string;
}

/**
 * The server's problems, keyed by the field they belong to. A problem with one entry of a map
 * (`providers.endpoints.openai`) goes to the map's field and names the entry, so the form can
 * show it next to the control.
 */
export function errorsByField(fields: SettingField[], problems: ValueProblem[] = []): Partial<Record<string, string>> {
  const errors: Partial<Record<string, string>> = {};
  for (const { path, message } of problems) {
    const field = fields.find((candidate) => path === candidate.path || path.startsWith(`${candidate.path}.`));
    const key = field?.path ?? path;
    const detail = path === key ? message : `${path.slice(key.length + 1)}: ${message}`;
    errors[key] = errors[key] ? `${errors[key]} ${detail}` : detail;
  }
  return errors;
}

/** What is wrong with a value by the schema's bounds, or null. The server has the last word. */
export function validateField(field: SettingField, value: unknown): string | null {
  if (!NUMBER_WIDGETS.includes(field.widget)) return null;
  if (value === null || value === undefined || value === "") return field.nullable ? null : copy.required;
  const number = Number(value);
  const { minimum, maximum } = field;
  if (Number.isNaN(number)) return copy.notNumber;
  if (field.type === "integer" && !Number.isInteger(number)) return copy.notWhole;
  if (minimum !== undefined && field.aboveMinimum && number <= minimum) return copy.above(minimum);
  if (minimum !== undefined && number < minimum) return copy.atLeast(minimum);
  if (maximum !== undefined && number > maximum) return copy.atMost(maximum);
  return null;
}

/** Whether a search finds the field by its path, name, description or section. */
export function matches(field: SettingField, query: string): boolean {
  const wanted = query.toLowerCase();
  return [field.path, field.title, field.description, field.section].some((text) =>
    text.toLowerCase().includes(wanted),
  );
}

/**
 * The hints this page cannot draw without. An API server started before the schema grew them
 * serves plain sliders and no glossary; what is missing is named, so the page can say so
 * instead of quietly looking wrong.
 */
export function schemaGaps(schema: SettingsSchema, fields: SettingField[]): string[] {
  const field = (path: string) => fields.find((candidate) => candidate.path === path);
  const gaps: string[] = [];
  if (!schema.ui_glossary) gaps.push(copy.glossaryGap);
  if (!field("scoring_cascade.low_threshold")?.pair) gaps.push(copy.pairsGap);
  if (!field("fetch.min_delay")?.effect) gaps.push(copy.effectsGap);
  return gaps;
}
