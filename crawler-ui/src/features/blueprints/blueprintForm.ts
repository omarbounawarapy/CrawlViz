// Blueprint data model: constants, validation and the form <-> blueprint
// conversion used by BlueprintManager. No UI in here.
//
// STRATEGIES is a hand-maintained copy of ALLOWED_STRATEGIES in
// routes/blueprint_schema.py; the long-term
// move is to render from a backend schema, as features/config does.

// ─── STRICT CONSTANTS ─────────────────────────────────────────────────────────

// The provider ids of LlmHandler.translators in src/crawlviz/llm/llm_handler.py.
export const BACKENDS = ["openrouter", "openai", "anthropic", "gemini", "nvidia", "groq", "huggingface", "local"];
/** The provider for a model on the user's own machine; it needs no key. */
export const LOCAL_PROVIDER = "local";

export const STRATEGIES = [
  "TOPICAL",
  "PATHFINDING",
  "EXPLORATION",
  "GOAL_ORIENTED",
  "DENSITY_FOCUSED",
  "UNCERTAINTY_BIASED",
];

export const TRANSFORMS_NO_CONFIG = ["strip", "lowercase", "deduplicate", "join"];
export const TRANSFORMS_WITH_CONFIG = {
  truncate: { param: "max_len", inputType: "number", default: 300, label: "Max Length" },
  regex: { param: "pattern", inputType: "text", default: "", label: "Pattern" },
  regex_extract: { param: "pattern", inputType: "text", default: "", label: "Pattern" },
};
export const ALL_TRANSFORMS = [...TRANSFORMS_NO_CONFIG, ...Object.keys(TRANSFORMS_WITH_CONFIG)];
export const EXPORT_TYPES = ["text", "real", "int", "json"];
export const FIELD_TYPES = ["scalar", "list"];
export const EXPANSION_STYLES = ["rich", "minimal"];

// `document` reads a page once, `container` once per element its XPath matches.
const EXTRACTION_MODES = ["document", "container"];

// The backend's own limits for a blueprint that sets none (src/crawlviz/config/config.py). Times are in
// seconds. The backend has no default for the no-progress timeout, so that one is the form's.
const DEFAULT_LIMITS = { max_nodes: 500, max_depth: 5, max_duration: 3600, no_progress_timeout: 120, stop_url: "" };

// Static profile registry — mirrors extraction_profiles.json
export const PROFILES = {
  wikimd_standard: {
    label: "WikiMD Standard",
    fields: ["title", "paragraphs", "headings", "lists", "infobox_items", "categories"],
  },
  wikipedia_standard: {
    label: "Wikipedia Standard",
    fields: ["title", "paragraphs", "headings", "lists", "infobox_items", "references", "categories"],
  },
  pubmed_standard: {
    label: "PubMed Standard",
    fields: ["title", "abstract", "authors", "keywords", "pmid", "publication_date"],
  },
  generic_article: { label: "Generic Article", fields: ["title", "headings", "paragraphs", "meta_description"] },
};

// Default blueprint that matches the exact schema
export const DEFAULT_BLUEPRINT = {
  blueprint_id: "",
  id: "",
  target_topic: "",
  seeds: [{ url: "", domain: "" }],
  domains: { "": { base_url: "", link_selector: "" } },
  scoring: {
    strategy: "TOPICAL",
    params: { scoring_type: "openrouter", model_information: "" },
  },
  expansion: { style: "rich", num_descriptions: 50, llm_type: "openrouter", llm_model: "" },
  extraction: { mode: "document", fields: {} },
  stop_conditions: DEFAULT_LIMITS,
};

// ─── VALIDATION ────────────────────────────────────────────────────────────────
// A topic made only of punctuation or spaces gives the scorer nothing to compare against. Same rule
// as the backend's (config/blueprint_schema.py): at least one letter, digit or underscore.
const TOPIC_HAS_WORD_CHARACTER = /[\p{L}\p{N}_]/u;

// validateBlueprint returns [{ id, message }]. `id` is the DOM id of the field to focus
// (see BlueprintManager's bpId), so an error can link straight to its field.

/** The names of the fields a crawl extracts: a profile without a list means all of its fields. */
export function extractedFields(extraction) {
  if (!extraction?.profile_mode) return Object.keys(extraction?.fields || {});
  return extraction.profile_field_checklist ?? PROFILES[extraction.profile_id]?.fields ?? [];
}

export function validateBlueprint(bp) {
  const errors = [];
  const add = (id, message) => errors.push({ id, message });
  if (!bp.blueprint_id?.trim()) add("bp-blueprint_id", "Blueprint ID is required.");
  if (!bp.id?.trim()) add("bp-id", "Run ID is required.");
  if (!bp.target_topic?.trim()) add("bp-target_topic", "Target topic is required.");
  else if (!TOPIC_HAS_WORD_CHARACTER.test(bp.target_topic))
    add("bp-target_topic", "Target topic needs at least one letter or digit. Describe the subject in words.");

  (bp.seeds || []).forEach((s, i) => {
    if (!s.url?.trim()) add(`bp-seed-${i}-url`, `Starting page ${i + 1}: URL is required.`);
    if (!s.domain?.trim()) add(`bp-seed-${i}-domain`, `Starting page ${i + 1}: domain is required.`);
  });
  if (!(bp.seeds || []).length) add("bp-seeds", "Add at least one starting page.");

  const domKeys = Object.keys(bp.domains || {});
  if (!domKeys.length) add("bp-domains", "Add at least one domain.");
  domKeys.forEach((k, i) => {
    if (!bp.domains[k].base_url?.trim()) add(`bp-domain-${i}-base`, `Domain "${k}": base URL is required.`);
    if (!bp.domains[k].link_selector?.trim()) add(`bp-domain-${i}-selector`, `Domain "${k}": link XPath is required.`);
  });

  if (!STRATEGIES.includes(bp.scoring?.strategy))
    add("bp-strategy", `Strategy must be one of: ${STRATEGIES.join(", ")}.`);
  if (!bp.scoring?.params?.scoring_type?.trim()) add("bp-scoring-type", "Scoring provider is required.");
  if (!bp.scoring?.params?.model_information?.trim()) add("bp-scoring-model", "Scoring model is required.");

  if (!EXPANSION_STYLES.includes(bp.expansion?.style))
    add("bp-expansion-style", "Expansion style must be rich or minimal.");
  if (!(bp.expansion?.num_descriptions >= 1)) add("bp-num-descriptions", "Descriptions per topic must be at least 1.");
  if (!bp.expansion?.llm_type?.trim()) add("bp-llm-type", "LLM backend is required.");
  if (!bp.expansion?.llm_model?.trim()) add("bp-llm-model", "LLM model is required.");

  if (!EXTRACTION_MODES.includes(bp.extraction?.mode ?? "document"))
    add("bp-extraction", `Extraction mode must be one of: ${EXTRACTION_MODES.join(", ")}.`);
  const fields = (!bp.extraction?.profile_mode && bp.extraction?.fields) || {};
  if (!extractedFields(bp.extraction).length) add("bp-extraction", "Choose or add at least one extraction field.");

  Object.entries(fields).forEach(([fname, f], i) => {
    if (!f.selector?.trim()) add(`bp-field-${i}-selector`, `Field "${fname}": XPath selector is required.`);
    if (!FIELD_TYPES.includes(f.type)) add(`bp-field-${i}-type`, `Field "${fname}": type must be scalar or list.`);
    if (!EXPORT_TYPES.includes(f.export_type))
      add(`bp-field-${i}-export`, `Field "${fname}": export type must be one of ${EXPORT_TYPES.join(", ")}.`);
    (f.transform || []).forEach((step, ti) => {
      if (!ALL_TRANSFORMS.includes(step.type))
        add(`bp-field-${i}-selector`, `Field "${fname}", step ${ti + 1}: "${step.type}" is not an allowed transform.`);
      if (step.type in TRANSFORMS_WITH_CONFIG) {
        const { param, label } = TRANSFORMS_WITH_CONFIG[step.type];
        if (step[param] === undefined || step[param] === "")
          add(
            `bp-field-${i}-selector`,
            `Field "${fname}", step ${ti + 1} (${step.type}): ${label.toLowerCase()} is required.`,
          );
      }
    });
  });

  const sc = bp.stop_conditions || {};
  [
    ["max_nodes", "Max pages"],
    ["max_depth", "Max depth"],
    ["max_duration", "Max duration"],
    ["no_progress_timeout", "No-progress timeout"],
  ].forEach(([k, name]) => {
    // The backend fills in the others when they are left out.
    if (sc[k] === undefined && k !== "no_progress_timeout") return;
    if (sc[k] === undefined || sc[k] === "" || isNaN(Number(sc[k]))) add(`bp-${k}`, `${name} must be a number.`);
  });

  return errors;
}

// ─── FORM ↔ BLUEPRINT CONVERSION ─────────────────────────────────────────────

// Each part of the form keeps the object it came from in `saved`, so a key the form does not show
// (a priority strategy, for example) is written back as it was.

export function blueprintToForm(bp) {
  bp = bp || DEFAULT_BLUEPRINT;
  const extraction = bp.extraction || {};
  const isProfile = !!extraction.profile_mode;
  const profileId = (isProfile && extraction.profile_id) || Object.keys(PROFILES)[0];
  const limits = { ...DEFAULT_LIMITS, ...bp.stop_conditions };

  return {
    saved: bp,
    blueprint_id: bp.blueprint_id || "",
    id: bp.id || "",
    target_topic: bp.target_topic || "",
    seeds: (bp.seeds || [{}]).map((s) => ({ saved: s, url: s.url || "", domain: s.domain || "" })),
    domains: Object.entries(bp.domains || {}).map(([key, v]) => ({
      saved: v,
      key,
      base_url: v.base_url || "",
      link_selector: v.link_selector || "",
    })),

    // scoring
    scoringStrategy: bp.scoring?.strategy || "TOPICAL",
    scoringType: bp.scoring?.params?.scoring_type || "openrouter",
    modelInformation: bp.scoring?.params?.model_information || "",

    // expansion
    expansionStyle: bp.expansion?.style || "rich",
    numDescriptions: bp.expansion?.num_descriptions ?? 50,
    llmType: bp.expansion?.llm_type || "openrouter",
    llmModel: bp.expansion?.llm_model || "",

    // extraction
    extractionMode: isProfile ? "profile" : "manual",
    profileId,
    profileChecklist: isProfile ? extractedFields(extraction) : [...PROFILES[profileId].fields],
    manualFields: Object.entries((!isProfile && extraction.fields) || {}).map(([name, f]) => ({
      saved: f,
      name,
      selector: f.selector || "",
      fieldType: f.type || "scalar",
      exportType: f.export_type || "text",
      transforms: (f.transform || []).map((t) => ({
        type: t.type,
        paramValue: t.max_len !== undefined ? String(t.max_len) : t.pattern !== undefined ? t.pattern : "",
      })),
    })),

    // stop
    maxNodes: limits.max_nodes,
    maxDepth: limits.max_depth,
    maxDuration: limits.max_duration,
    noProgressTimeout: limits.no_progress_timeout,
    stopUrl: limits.stop_url || "",
  };
}

function transformToStep({ type, paramValue }) {
  if (!(type in TRANSFORMS_WITH_CONFIG)) return { type };
  const { param, inputType } = TRANSFORMS_WITH_CONFIG[type];
  return { type, [param]: inputType === "number" ? Number(paramValue) : paramValue };
}

function formToExtraction(form) {
  const {
    fields: _fields,
    profile_mode: _mode,
    profile_id: _id,
    profile_field_checklist: _list,
    ...kept
  } = form.saved.extraction || {};
  const extraction = { mode: "document", ...kept };
  if (form.extractionMode === "profile") {
    // The backend fills in the selectors of these fields.
    return {
      ...extraction,
      profile_mode: true,
      profile_id: form.profileId,
      profile_field_checklist: form.profileChecklist,
    };
  }
  const named = form.manualFields.filter((field) => field.name.trim());
  const fields = named.map(({ saved, name, selector, fieldType, exportType, transforms }) => [
    name.trim(),
    { ...saved, selector, type: fieldType, transform: transforms.map(transformToStep), export_type: exportType },
  ]);
  return { ...extraction, fields: Object.fromEntries(fields) };
}

export function formToBlueprint(form) {
  const { saved } = form;
  const domains = form.domains
    .filter((domain) => domain.key.trim())
    .map(({ saved: kept, key, base_url, link_selector }) => [key.trim(), { ...kept, base_url, link_selector }]);

  return {
    ...saved,
    blueprint_id: form.blueprint_id,
    id: form.id,
    target_topic: form.target_topic,
    seeds: form.seeds.map(({ saved: kept, url, domain }) => ({ ...kept, url, domain })),
    domains: Object.fromEntries(domains),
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
      num_descriptions: Number(form.numDescriptions),
      llm_type: form.llmType,
      llm_model: form.llmModel,
    },
    extraction: formToExtraction(form),
    stop_conditions: {
      ...saved.stop_conditions,
      max_nodes: Number(form.maxNodes),
      max_depth: Number(form.maxDepth),
      max_duration: Number(form.maxDuration),
      no_progress_timeout: Number(form.noProgressTimeout),
      stop_url: form.stopUrl || "",
    },
  };
}

/** The form's fields with `added` after them. Untouched blank ones go, and a taken name gets a number. */
export function withAddedFields(fields, added) {
  const result = fields.filter((f) => f.name.trim() || f.selector.trim());
  for (const field of added) {
    const taken = new Set(result.map((f) => f.name));
    let name = field.name;
    for (let number = 2; taken.has(name); number += 1) name = `${field.name}_${number}`;
    result.push({ ...field, name });
  }
  return result;
}
