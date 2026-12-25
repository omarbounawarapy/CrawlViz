/** What a blueprint file holds, and the values its parts may have. */

/**
 * A blueprint as it is stored. People edit these files by hand, so any part can be missing; what
 * the form does not know is carried along and written back.
 */
export interface BlueprintFile {
  blueprint_id?: string;
  id?: string;
  target_topic?: string;
  seeds?: SeedEntry[];
  domains?: Record<string, DomainEntry>;
  scoring?: { strategy?: string; params?: { scoring_type?: string; model_information?: string } };
  expansion?: { style?: string; num_descriptions?: number | null; llm_type?: string; llm_model?: string };
  extraction?: Extraction;
  stop_conditions?: { [Limit in keyof Limits]?: Limits[Limit] | null } & { priority_strategy?: string };
}

export interface SeedEntry {
  url?: string;
  domain?: string;
}

export interface DomainEntry {
  base_url?: string;
  link_selector?: string;
}

export interface TransformStep {
  type: string;
  max_len?: number | null;
  pattern?: string;
}

export interface FieldEntry {
  selector?: string;
  type?: string;
  transform?: TransformStep[];
  export_type?: string;
}

/** Fields written by hand, or in profile mode the known site whose fields the backend fills in. */
export interface Extraction {
  mode?: string;
  fields?: Record<string, FieldEntry>;
  profile_mode?: boolean;
  profile_id?: string | null;
  /** The profile's fields to keep; none listed means all of them. */
  profile_field_checklist?: string[] | null;
}

/** Times are in seconds. */
export interface Limits {
  max_nodes: number;
  max_depth: number;
  max_duration: number;
  no_progress_timeout: number;
  stop_url: string;
}

// The provider ids of LlmHandler.translators in src/crawlviz/llm/llm_handler.py.
export const BACKENDS = ["openrouter", "openai", "anthropic", "gemini", "nvidia", "groq", "huggingface", "local"];
/** The provider for a model on the user's own machine; it needs no key. */
export const LOCAL_PROVIDER = "local";
const DEFAULT_PROVIDER = "openrouter";

// ALLOWED_STRATEGIES in src/crawlviz/config/blueprint_schema.py.
export const STRATEGIES = [
  "TOPICAL",
  "PATHFINDING",
  "EXPLORATION",
  "GOAL_ORIENTED",
  "DENSITY_FOCUSED",
  "UNCERTAINTY_BIASED",
];
export const EXPANSION_STYLES = ["rich", "minimal"];
/** `document` reads a page once, `container` once per element its XPath matches. */
export const EXTRACTION_MODES = ["document", "container"];
export const DEFAULT_EXTRACTION_MODE = "document";
export const EXPORT_TYPES = ["text", "real", "int", "json"];
export const FIELD_TYPES = ["scalar", "list"];

export interface TransformSetting {
  param: "max_len" | "pattern";
  inputType: "number" | "text";
  initial: string;
  label: string;
}

const PATTERN: TransformSetting = { param: "pattern", inputType: "text", initial: "", label: "Pattern" };
const TRANSFORM_SETTINGS = new Map<string, TransformSetting>([
  ["truncate", { param: "max_len", inputType: "number", initial: "300", label: "Max Length" }],
  ["regex", PATTERN],
  ["regex_extract", PATTERN],
]);

export const TRANSFORMS = ["strip", "lowercase", "deduplicate", "join", ...TRANSFORM_SETTINGS.keys()];

/** The one setting a transform takes, if it takes one. */
export const settingOf = (transform: string) => TRANSFORM_SETTINGS.get(transform);

export interface Profile {
  label: string;
  fields: string[];
}

/** The known sites, as in src/crawlviz/config/extraction_profiles.json. */
export const PROFILES = new Map<string, Profile>([
  [
    "wikimd_standard",
    {
      label: "WikiMD Standard",
      fields: ["title", "paragraphs", "headings", "lists", "infobox_items", "categories"],
    },
  ],
  [
    "wikipedia_standard",
    {
      label: "Wikipedia Standard",
      fields: ["title", "paragraphs", "headings", "lists", "infobox_items", "references", "categories"],
    },
  ],
  [
    "pubmed_standard",
    {
      label: "PubMed Standard",
      fields: ["title", "abstract", "authors", "keywords", "pmid", "publication_date"],
    },
  ],
  ["generic_article", { label: "Generic Article", fields: ["title", "headings", "paragraphs", "meta_description"] }],
]);
export const DEFAULT_PROFILE = "wikimd_standard";

export const profileFields = (id: string | null | undefined) => PROFILES.get(id ?? "")?.fields ?? [];

/** The names of the fields a crawl extracts. */
export function extractedFields(extraction: Extraction | undefined): string[] {
  if (!extraction?.profile_mode) return Object.keys(extraction?.fields ?? {});
  return extraction.profile_field_checklist ?? profileFields(extraction.profile_id);
}

/**
 * The backend's own limits for a blueprint that sets none (src/crawlviz/config/config.py). It has
 * no default for the no-progress timeout, so that one is the form's.
 */
export const DEFAULT_LIMITS: Limits = {
  max_nodes: 500,
  max_depth: 5,
  max_duration: 3600,
  no_progress_timeout: 120,
  stop_url: "",
};

/** What a new blueprint starts from. */
export const DEFAULT_BLUEPRINT = {
  blueprint_id: "",
  id: "",
  target_topic: "",
  seeds: [{ url: "", domain: "" }],
  domains: { "": { base_url: "", link_selector: "" } },
  scoring: { strategy: "TOPICAL", params: { scoring_type: DEFAULT_PROVIDER, model_information: "" } },
  expansion: { style: "rich", num_descriptions: 50, llm_type: DEFAULT_PROVIDER, llm_model: "" },
  extraction: { mode: DEFAULT_EXTRACTION_MODE, fields: {} },
  stop_conditions: DEFAULT_LIMITS,
} satisfies BlueprintFile;
