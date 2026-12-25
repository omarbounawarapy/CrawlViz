/** The blueprint form's own state, and its conversion from and to a blueprint file. */
import {
  DEFAULT_BLUEPRINT,
  DEFAULT_EXTRACTION_MODE,
  DEFAULT_LIMITS,
  DEFAULT_PROFILE,
  extractedFields,
  profileFields,
  settingOf,
  type BlueprintFile,
  type DomainEntry,
  type Extraction,
  type FieldEntry,
  type SeedEntry,
  type TransformStep,
} from "./blueprintFormat";

// Each part of the form keeps the object it came from in `saved`, so a key the form does not show
// (a priority strategy, for example) is written back as it was.

export interface SeedRow {
  saved?: SeedEntry;
  url: string;
  domain: string;
}

export interface DomainRow {
  saved?: DomainEntry;
  key: string;
  baseUrl: string;
  linkSelector: string;
}

export interface TransformRow {
  type: string;
  paramValue: string;
}

export interface FieldRow {
  saved?: FieldEntry;
  name: string;
  selector: string;
  fieldType: string;
  exportType: string;
  transforms: TransformRow[];
}

/** A number as it was stored, or the text of its box while it is edited. */
export type NumberText = number | string;

export interface BlueprintFormState {
  saved: BlueprintFile;
  blueprintId: string;
  runId: string;
  targetTopic: string;
  seeds: SeedRow[];
  domains: DomainRow[];
  scoringStrategy: string;
  scoringType: string;
  modelInformation: string;
  expansionStyle: string;
  numDescriptions: NumberText;
  llmType: string;
  llmModel: string;
  extractionMode: "profile" | "manual";
  profileId: string;
  profileChecklist: string[];
  manualFields: FieldRow[];
  maxNodes: NumberText;
  maxDepth: NumberText;
  maxDuration: NumberText;
  noProgressTimeout: NumberText;
  stopUrl: string;
}

export const BLANK_SEED: SeedRow = { url: "", domain: "" };
export const BLANK_DOMAIN: DomainRow = { key: "", baseUrl: "", linkSelector: "" };
export const BLANK_FIELD: FieldRow = {
  name: "",
  selector: "",
  fieldType: "scalar",
  exportType: "text",
  transforms: [],
};

const toFieldRow = ([name, saved]: [string, FieldEntry]): FieldRow => ({
  saved,
  name,
  selector: saved.selector ?? "",
  fieldType: saved.type ?? BLANK_FIELD.fieldType,
  exportType: saved.export_type ?? BLANK_FIELD.exportType,
  transforms: (saved.transform ?? []).map((step) => ({
    type: step.type,
    paramValue: String(step.max_len ?? step.pattern ?? ""),
  })),
});

function extractionToForm(extraction: Extraction = {}) {
  const isProfile = Boolean(extraction.profile_mode);
  const profileId = (isProfile && extraction.profile_id) || DEFAULT_PROFILE;
  return {
    extractionMode: isProfile ? ("profile" as const) : ("manual" as const),
    profileId,
    profileChecklist: isProfile ? extractedFields(extraction) : profileFields(profileId),
    manualFields: isProfile ? [] : Object.entries(extraction.fields ?? {}).map(toFieldRow),
  };
}

function relevanceToForm({ scoring, expansion }: BlueprintFile) {
  const { scoring: newScoring, expansion: newExpansion } = DEFAULT_BLUEPRINT;
  const { params = {}, strategy = newScoring.strategy } = scoring ?? {};
  return {
    scoringStrategy: strategy,
    scoringType: params.scoring_type ?? newScoring.params.scoring_type,
    modelInformation: params.model_information ?? "",
    expansionStyle: expansion?.style ?? newExpansion.style,
    numDescriptions: expansion?.num_descriptions ?? newExpansion.num_descriptions,
    llmType: expansion?.llm_type ?? newExpansion.llm_type,
    llmModel: expansion?.llm_model ?? "",
  };
}

export function blueprintToForm(blueprint: BlueprintFile): BlueprintFormState {
  const limits = { ...DEFAULT_LIMITS, ...blueprint.stop_conditions };
  return {
    saved: blueprint,
    blueprintId: blueprint.blueprint_id ?? "",
    runId: blueprint.id ?? "",
    targetTopic: blueprint.target_topic ?? "",
    seeds: (blueprint.seeds ?? [{}]).map((saved) => ({ saved, url: saved.url ?? "", domain: saved.domain ?? "" })),
    domains: Object.entries(blueprint.domains ?? {}).map(([key, saved]) => ({
      saved,
      key,
      baseUrl: saved.base_url ?? "",
      linkSelector: saved.link_selector ?? "",
    })),
    ...relevanceToForm(blueprint),
    ...extractionToForm(blueprint.extraction),
    maxNodes: limits.max_nodes ?? "",
    maxDepth: limits.max_depth ?? "",
    maxDuration: limits.max_duration ?? "",
    noProgressTimeout: limits.no_progress_timeout ?? "",
    stopUrl: limits.stop_url ?? "",
  };
}

/** The number in a box; NaN for an empty one, which validation then asks for. */
const numberIn = (text: NumberText) => (text === "" ? NaN : Number(text));

function toStep({ type, paramValue }: TransformRow): TransformStep {
  const setting = settingOf(type);
  if (!setting) return { type };
  return setting.param === "max_len" ? { type, max_len: numberIn(paramValue) } : { type, pattern: paramValue };
}

// What the form writes itself; the choice of fields differs between a profile and fields by hand.
const FIELD_CHOICE = new Set(["fields", "profile_mode", "profile_id", "profile_field_checklist"]);

function formToExtraction(form: BlueprintFormState): Extraction {
  const kept = Object.entries(form.saved.extraction ?? {}).filter(([key]) => !FIELD_CHOICE.has(key));
  const extraction: Extraction = { mode: DEFAULT_EXTRACTION_MODE, ...Object.fromEntries(kept) };
  if (form.extractionMode === "profile") {
    // The backend fills in the selectors of these fields.
    return {
      ...extraction,
      profile_mode: true,
      profile_id: form.profileId,
      profile_field_checklist: form.profileChecklist,
    };
  }
  const fields = form.manualFields.map(({ saved, name, selector, fieldType, exportType, transforms }) => [
    name.trim(),
    { ...saved, selector, type: fieldType, transform: transforms.map(toStep), export_type: exportType },
  ]);
  return { ...extraction, fields: Object.fromEntries(fields) as Record<string, FieldEntry> };
}

export function formToBlueprint(form: BlueprintFormState) {
  const { saved } = form;
  return {
    ...saved,
    blueprint_id: form.blueprintId,
    id: form.runId,
    target_topic: form.targetTopic,
    seeds: form.seeds.map(({ saved: kept, url, domain }) => ({ ...kept, url, domain })),
    domains: Object.fromEntries(
      form.domains.map(({ saved: kept, key, baseUrl, linkSelector }) => [
        key.trim(),
        { ...kept, base_url: baseUrl, link_selector: linkSelector },
      ]),
    ),
    scoring: {
      ...saved.scoring,
      strategy: form.scoringStrategy,
      params: {
        ...saved.scoring?.params,
        scoring_type: form.scoringType,
        model_information: form.modelInformation,
      },
    },
    expansion: {
      ...saved.expansion,
      style: form.expansionStyle,
      num_descriptions: numberIn(form.numDescriptions),
      llm_type: form.llmType,
      llm_model: form.llmModel,
    },
    extraction: formToExtraction(form),
    stop_conditions: {
      ...saved.stop_conditions,
      max_nodes: numberIn(form.maxNodes),
      max_depth: numberIn(form.maxDepth),
      max_duration: numberIn(form.maxDuration),
      no_progress_timeout: numberIn(form.noProgressTimeout),
      stop_url: form.stopUrl,
    },
  } satisfies BlueprintFile;
}

/** The form's fields with `added` after them. Untouched blank ones go, and a taken name gets a number. */
export function withAddedFields(fields: FieldRow[], added: FieldRow[]): FieldRow[] {
  const result = fields.filter((field) => field.name.trim() || field.selector.trim());
  for (const field of added) {
    const taken = new Set(result.map(({ name }) => name));
    let name = field.name;
    for (let number = 2; taken.has(name); number += 1) name = `${field.name}_${String(number)}`;
    result.push({ ...field, name });
  }
  return result;
}
