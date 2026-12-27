/** The words of the blueprints page. */
import { formatCount, plural } from "../../shared/lib";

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
  seedDomainUnknown: (number: number, domain: string) =>
    `Starting page ${String(number)}: "${domain}" is not the base URL of a domain below.`,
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

export const pageMessages = {
  title: "Blueprints",
  lead: "A blueprint says where a crawl starts, what counts as relevant, and when it stops.",
  failed: (reason: string) => `The blueprints could not be loaded. ${reason}`,
  retry: "Try again",
  saved: "Saved blueprints",
  create: "New blueprint",
  none: "No blueprints yet. Create one to describe a crawl.",
  choose: "Choose a blueprint to edit it, or create a new one.",
  back: "Back",
  next: (step: string) => `Next: ${step}`,
} as const;

export const discardMessages = {
  title: "Unsaved changes",
  question: "You have unsaved changes. Discard them?",
  discard: "Discard changes",
  keep: "Keep editing",
} as const;

export const toolbarMessages = {
  fileName: "File name",
  fileNameExample: "e.g. my-topic.json",
  view: "Editor view",
  form: "Form",
  json: "JSON",
  unsaved: "Unsaved changes",
  create: "Create",
  save: "Save",
  steps: "Blueprint steps",
  hasErrors: "has errors",
  toFix: (count: number) => `${formatCount(count)} ${plural(count, "thing", "things")} to fix before saving`,
} as const;

export const aboutMessages = {
  title: "Basics",
  blueprintId: "Blueprint ID",
  blueprintIdHint: "A short name for this blueprint.",
  blueprintIdExample: "my_topic_crawl",
  runId: "Run ID",
  runIdHint: "Labels the crawls it produces.",
  runIdExample: "run_1",
  topic: "Target topic",
  topicHint: "The crawler scores every link against this.",
  topicExample: "e.g. Type 2 diabetes",
} as const;

export const sourcesMessages = {
  seeds: "Starting pages",
  seed: (number: number) => `Page ${formatCount(number)}`,
  url: "URL",
  urlExample: "https://example.org/wiki/Topic",
  domain: "Domain",
  domainHint: "The base URL of one of the domains below.",
  siteExample: "https://example.org",
  addSeed: "Add starting page",
  domains: "Domains",
  domainNumber: (number: number) => `Domain ${formatCount(number)}`,
  key: "Domain key",
  keyHint: "A short name for this site.",
  keyExample: "example",
  baseUrl: "Base URL",
  selector: "Link XPath",
  selectorHint: "Picks the links to follow on each page.",
  selectorExample: ".//a[starts-with(@href, '/wiki/')]",
  addDomain: "Add domain",
} as const;

export const relevanceMessages = {
  scoring: "Scoring",
  useLocal: "Use a model on this machine",
  localNote: "No API key, no daily limit, and no page leaves the machine. It needs a server such as Ollama.",
  localServers: "a model on your machine: Ollama, LM Studio, vLLM, llama.cpp",
  strategy: "Strategy",
  provider: "Scoring provider",
  providerHint: "The LLM service that scores links. Its endpoint is set under Providers.",
  model: "Scoring model",
  modelExample: "provider/model-name",
  expansion: "Expansion",
  style: "Style",
  descriptions: "Descriptions per topic",
  descriptionsHint: "How many descriptions of the topic the LLM writes; links are compared against them.",
  backend: "LLM backend",
  llmModel: "LLM model",
  price: (input: string, output: string) => `per million tokens: ${input} in, ${output} out`,
} as const;

export const extractionMessages = {
  title: "Extraction",
  mode: "Extraction mode",
  profile: "Site profile",
  manual: "Manual fields",
  profileHint: "Selectors and transforms are filled in for you.",
  fieldsToKeep: "Fields to keep",
  selectAll: "Select all",
  clearAll: "Clear all",
  field: (number: number) => `Field ${formatCount(number)}`,
  name: "Name",
  nameExample: "e.g. title",
  selector: "XPath selector",
  selectorExample: "//h1[@id='firstHeading']",
  type: "Type",
  storedAs: "Stored as",
  addField: "Add field",
  transforms: "Transforms",
  transformsHint: "Applied in order to each extracted value.",
  transform: (number: number) => `Transform ${formatCount(number)}`,
  noSetting: "No setting",
  remove: "Remove",
  removeTransform: (number: number) => `Remove transform ${formatCount(number)}`,
  addTransform: "Add transform",
} as const;

const fields = (count: number) => `${formatCount(count)} ${plural(count, "field", "fields")}`;

export const proposeMessages = {
  title: "Propose fields from a page",
  addresses: "Page addresses",
  addressesHint: (most: number) =>
    `Up to ${formatCount(most)} pages of the same kind, separated by spaces. More pages give steadier selectors.`,
  wanted: "What to keep",
  wantedHint: "Optional, for example: names, prices and ratings.",
  propose: "Propose fields",
  reading: "Reading the pages…",
  note: (model: string) => `Reads the pages and asks ${model} once or twice. Each selector is tried before you see it.`,
  chooseModel: "Choose an LLM backend and model under Relevance first.",
  giveAddress: "Give the address of a page to read.",
  tooMany: (most: number) => `Give at most ${formatCount(most)} addresses.`,
  proposed: "Proposed fields, with what each found",
  found: (type: string, matched: number, pages: number) =>
    `${type}, found on ${formatCount(matched)} of ${formatCount(pages)} ${plural(pages, "page", "pages")}`,
  add: (count: number) => `Add ${fields(count)}`,
  leftOut: (count: number) => `${fields(count)} left out`,
  noneWorked: "No proposed field worked on these pages. Try another page.",
} as const;

export const limitMessages = {
  title: "Stop conditions",
  pages: "Max pages",
  depth: "Max depth",
  depthHint: "Links followed from a starting page.",
  duration: "Max duration (seconds)",
  noProgress: "No-progress timeout (seconds)",
  noProgressHint: "Stops if no new page is found for this long.",
  length: (duration: string) => `That is ${duration}.`,
  stopUrl: "Stop URL (optional)",
  stopUrlHint: "Stop as soon as this page is reached. Leave empty to disable.",
} as const;

export const reviewMessages = {
  title: "What this will run",
  noTopic: "No target topic set.",
  startsFrom: "Starts from",
  pages: (count: number) => `${formatCount(count)} ${plural(count, "page", "pages")}`,
  domains: "Domains",
  strategy: "Scoring strategy",
  scoredBy: "Scored by",
  fields: "Extraction fields",
  stopsAfter: "Stops after",
  calls: "LLM calls (estimate)",
  callsPending: "…",
  callsUpTo: (calls: number) => `up to ${formatCount(calls)}`,
  callsCapped: "Capped by the per-crawl call limit.",
  callsNote: "From the example page, at the saved settings.",
  depth: "Maximum depth",
  links: (depth: number) => `${formatCount(depth)} ${plural(depth, "link", "links")} from a start page`,
  run: "Run this blueprint",
  saveFirst: "Save first to run the saved version",
  remove: "Delete blueprint",
  confirmRemove: "Confirm delete",
} as const;
