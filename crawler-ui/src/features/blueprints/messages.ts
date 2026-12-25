/** The words of the blueprints page. */

const listed = (values: readonly string[]) => values.join(", ");

/** What is wrong with a blueprint and what to do about it. */
export const problemMessages = {
  fileName: "Give the blueprint a file name.",
  blueprintId: "Blueprint ID is required.",
  runId: "Run ID is required.",
  topic: "Target topic is required.",
  topicWithoutWords: "Target topic needs at least one letter or digit. Describe the subject in words.",
  noSeeds: "Add at least one starting page.",
  seedUrl: (number: number) => `Starting page ${String(number)}: URL is required.`,
  seedDomain: (number: number) => `Starting page ${String(number)}: domain is required.`,
  noDomains: "Add at least one domain.",
  domainKey: (number: number) => `Domain ${String(number)}: key is required.`,
  domainBase: (name: string | number) => `Domain ${String(name)}: base URL is required.`,
  domainSelector: (name: string | number) => `Domain ${String(name)}: link XPath is required.`,
  strategy: (allowed: readonly string[]) => `Strategy must be one of: ${listed(allowed)}.`,
  scoringProvider: "Scoring provider is required.",
  scoringModel: "Scoring model is required.",
  expansionStyle: (allowed: readonly string[]) => `Expansion style must be one of: ${listed(allowed)}.`,
  descriptions: "Descriptions per topic must be at least 1.",
  llmBackend: "LLM backend is required.",
  llmModel: "LLM model is required.",
  extractionMode: (allowed: readonly string[]) => `Extraction mode must be one of: ${listed(allowed)}.`,
  noFields: "Choose or add at least one extraction field.",
  fieldName: (number: number) => `Field ${String(number)}: name is required.`,
  fieldSelector: (name: string | number) => `Field ${String(name)}: XPath selector is required.`,
  fieldType: (name: string | number, allowed: readonly string[]) =>
    `Field ${String(name)}: type must be one of: ${listed(allowed)}.`,
  fieldExport: (name: string | number, allowed: readonly string[]) =>
    `Field ${String(name)}: "Stored as" must be one of: ${listed(allowed)}.`,
  fieldStep: (name: string | number, step: number, problem: string) =>
    `Field ${String(name)}, transform ${String(step)}: ${problem}`,
  unknownTransform: (type: string) => `"${type}" is not an allowed transform.`,
  transformSetting: (type: string, setting: string) => `${type} needs a value for ${setting.toLowerCase()}.`,
  repeatedName: (name: string) =>
    name ? `"${name}" is used twice. Give each one its own name.` : "Two entries have no name. Name or remove them.",
  notANumber: (name: string) => `${name} must be a number.`,
} as const;

export const editorMessages = {
  created: "Created",
  saved: "Saved",
  deleted: "Deleted",
  invalidJson: (reason: string) => `The JSON is not a valid blueprint: ${reason}.`,
  invalidJsonForForm: (reason: string) =>
    `The JSON is not a valid blueprint: ${reason}. Fix it before switching to the form.`,
} as const;

export const modelMessages = {
  localServer: "your local server",
  noLocalServer: "No local server answers yet. Test the model to see what to do.",
  noLocalModel: "Your local server has no model yet.",
  loading: (provider: string) => `Loading the models ${provider} offers.`,
  offered: (models: string, provider: string) => `Type a name, or pick from the ${models} ${provider} offers.`,
} as const;
