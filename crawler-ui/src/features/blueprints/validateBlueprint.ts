/** What is wrong with a blueprint, in words, each with the form field that fixes it. */
import {
  DEFAULT_EXTRACTION_MODE,
  EXPANSION_STYLES,
  EXPORT_TYPES,
  EXTRACTION_MODES,
  FIELD_TYPES,
  STRATEGIES,
  TRANSFORMS,
  extractedFields,
  settingOf,
  type BlueprintFile,
  type DomainEntry,
  type FieldEntry,
  type TransformStep,
} from "./blueprintFormat";
import { formToBlueprint, type BlueprintFormState } from "./blueprintForm";
import { problemMessages as copy } from "./messages";

export interface BlueprintProblem {
  /** The DOM id of the field to focus. */
  id: string;
  message: string;
}

/** A field's id and what is wrong with it, or false when nothing is. */
type Check = false | readonly [id: string, message: string];

// A topic made only of punctuation or spaces gives the scorer nothing to compare against. Same rule
// as the backend's (config/blueprint_schema.py): at least one letter, digit or underscore.
const WORD_CHARACTER = /[\p{L}\p{N}_]/u;

// The file is typed by hand, so a text can turn out to be something else.
const isBlank = (value: unknown) => typeof value !== "string" || !value.trim();
const isNumber = (value: unknown) => value !== "" && value !== null && Number.isFinite(Number(value));
const isOneOf = (allowed: readonly string[], value: string | undefined) =>
  value !== undefined && allowed.includes(value);

const aboutChecks = ({ blueprint_id: blueprintId, id, target_topic: topic }: BlueprintFile): Check[] => [
  isBlank(blueprintId) && ["bp-blueprint_id", copy.blueprintId],
  isBlank(id) && ["bp-id", copy.runId],
  isBlank(topic) && ["bp-target_topic", copy.topic],
  !isBlank(topic) && !WORD_CHARACTER.test(topic ?? "") && ["bp-target_topic", copy.topicWithoutWords],
];

const domainChecks = ([key, domain]: [string, DomainEntry], index: number): Check[] => {
  const id = `bp-domain-${String(index)}`;
  const name = key || index + 1;
  return [
    isBlank(key) && [`${id}-key`, copy.domainKey(index + 1)],
    isBlank(domain.base_url) && [`${id}-base`, copy.domainBase(name)],
    isBlank(domain.link_selector) && [`${id}-selector`, copy.domainSelector(name)],
  ];
};

function sourceChecks({ seeds = [], domains = {} }: BlueprintFile): Check[] {
  const entries = Object.entries(domains);
  const sites = entries.map(([, domain]) => domain.base_url);
  return [
    ...seeds.flatMap((seed, index): Check[] => [
      isBlank(seed.url) && [`bp-seed-${String(index)}-url`, copy.seedUrl(index + 1)],
      isBlank(seed.domain) && [`bp-seed-${String(index)}-domain`, copy.seedDomain(index + 1)],
      // The crawler looks the domain up by its base URL, letter for letter.
      !isBlank(seed.domain) &&
        !sites.includes(seed.domain) && [
          `bp-seed-${String(index)}-domain`,
          copy.seedDomainUnknown(index + 1, seed.domain ?? ""),
        ],
    ]),
    seeds.length === 0 && ["bp-seeds", copy.noSeeds],
    entries.length === 0 && ["bp-domains", copy.noDomains],
    ...entries.flatMap(domainChecks),
  ];
}

const relevanceChecks = ({ scoring, expansion }: BlueprintFile): Check[] => [
  !isOneOf(STRATEGIES, scoring?.strategy) && ["bp-strategy", copy.strategy(STRATEGIES)],
  isBlank(scoring?.params?.scoring_type) && ["bp-scoring-type", copy.scoringProvider],
  isBlank(scoring?.params?.model_information) && ["bp-scoring-model", copy.scoringModel],
  !isOneOf(EXPANSION_STYLES, expansion?.style) && ["bp-expansion-style", copy.expansionStyle(EXPANSION_STYLES)],
  !((expansion?.num_descriptions ?? 0) >= 1) && ["bp-num-descriptions", copy.descriptions],
  isBlank(expansion?.llm_type) && ["bp-llm-type", copy.llmBackend],
  isBlank(expansion?.llm_model) && ["bp-llm-model", copy.llmModel],
];

function stepProblem(step: TransformStep): string | null {
  if (!isOneOf(TRANSFORMS, step.type)) return copy.unknownTransform(step.type);
  const setting = settingOf(step.type);
  if (!setting) return null;
  const value = step[setting.param];
  const isMissing = setting.inputType === "number" ? !isNumber(value ?? "") : isBlank(value);
  return isMissing ? copy.transformSetting(step.type, setting.label) : null;
}

const fieldChecks = ([name, field]: [string, FieldEntry], index: number): Check[] => {
  const id = `bp-field-${String(index)}`;
  const label = name || index + 1;
  return [
    isBlank(name) && [`${id}-name`, copy.fieldName(index + 1)],
    isBlank(field.selector) && [`${id}-selector`, copy.fieldSelector(label)],
    // The backend fills these two in when they are left out.
    field.type !== undefined && !isOneOf(FIELD_TYPES, field.type) && [`${id}-type`, copy.fieldType(label, FIELD_TYPES)],
    field.export_type !== undefined &&
      !isOneOf(EXPORT_TYPES, field.export_type) && [`${id}-export`, copy.fieldExport(label, EXPORT_TYPES)],
    ...(field.transform ?? []).map((step, position): Check => {
      const problem = stepProblem(step);
      return problem !== null && [`${id}-selector`, copy.fieldStep(label, position + 1, problem)];
    }),
  ];
};

function extractionChecks({ extraction = {} }: BlueprintFile): Check[] {
  const { mode = DEFAULT_EXTRACTION_MODE, fields = {}, profile_mode: isProfile } = extraction;
  return [
    !isOneOf(EXTRACTION_MODES, mode) && ["bp-extraction", copy.extractionMode(EXTRACTION_MODES)],
    extractedFields(extraction).length === 0 && ["bp-extraction", copy.noFields],
    ...(isProfile ? [] : Object.entries(fields).flatMap(fieldChecks)),
  ];
}

function limitChecks({ stop_conditions: limits = {} }: BlueprintFile): Check[] {
  const { max_nodes: pages = 1, max_depth: depth = 1, max_duration: duration = 1 } = limits; // the backend has defaults
  return [
    !isNumber(pages) && ["bp-max_nodes", copy.notANumber("Max pages")],
    !isNumber(depth) && ["bp-max_depth", copy.notANumber("Max depth")],
    !isNumber(duration) && ["bp-max_duration", copy.notANumber("Max duration")],
    !isNumber(limits.no_progress_timeout ?? "") && ["bp-no_progress_timeout", copy.notANumber("No-progress timeout")],
  ];
}

const problemsOf = (checks: Check[]): BlueprintProblem[] =>
  checks.flatMap((check) => (check ? [{ id: check[0], message: check[1] }] : []));

export const validateBlueprint = (blueprint: BlueprintFile): BlueprintProblem[] =>
  problemsOf([
    ...aboutChecks(blueprint),
    ...sourceChecks(blueprint),
    ...relevanceChecks(blueprint),
    ...extractionChecks(blueprint),
    ...limitChecks(blueprint),
  ]);

/** The names that are taken by an earlier row; a file can hold each name once. */
function repeatedNames(names: string[], idOf: (index: number) => string): Check[] {
  const trimmed = names.map((name) => name.trim());
  return trimmed.map((name, index) => trimmed.indexOf(name) < index && [idOf(index), copy.repeatedName(name)]);
}

/**
 * What is wrong in the form. Repeated names come first and alone: in the blueprint they are one
 * entry, so the rows after them would be numbered wrongly.
 */
export function validateForm(form: BlueprintFormState): BlueprintProblem[] {
  const fields = form.extractionMode === "manual" ? form.manualFields : [];
  const repeated = problemsOf([
    ...repeatedNames(
      form.domains.map(({ key }) => key),
      (index) => `bp-domain-${String(index)}-key`,
    ),
    ...repeatedNames(
      fields.map(({ name }) => name),
      (index) => `bp-field-${String(index)}-name`,
    ),
  ]);
  return repeated.length > 0 ? repeated : validateBlueprint(formToBlueprint(form));
}
