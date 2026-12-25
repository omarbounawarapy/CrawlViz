import { describe, it, expect } from "vitest";
import schema from "./fixtures/schema.json";
import { settingField } from "./fixtures/settingField";
import defaults from "./fixtures/defaults.json";
import {
  changedSections,
  buildFields,
  errorsByField,
  groupBySection,
  matches,
  schemaGaps,
  validateField,
  type SettingField,
} from "./settingsFields";
import { buildPatch, getIn, setIn, withPatch } from "./settingsValues";

const fields = buildFields(schema);

/** The field at a path; the test fails when the schema has none. */
function fieldAt(path: string): SettingField {
  const field = fields.find((candidate) => candidate.path === path);
  if (!field) throw new Error(`The schema has no ${path}`);
  return field;
}

describe("buildFields", () => {
  it("flattens nested pipeline settings with their group", () => {
    const f = fieldAt("pipelines.filter.workers");
    expect(f).toMatchObject({ group: "filter", topKey: "pipelines", type: "integer", minimum: 1, maximum: 64 });
  });

  it("reads hints and unwraps nullable numbers", () => {
    expect(fieldAt("fetch.min_delay")).toMatchObject({ apply: "live", unit: "s", widget: "number" });
    expect(fieldAt("llm.max_tokens")).toMatchObject({ nullable: true, type: "integer" });
    expect(fieldAt("fetch.extra_headers").widget).toBe("headers");
    expect(fieldAt("nlp.composite_weights").widget).toBe("weights");
    expect(fieldAt("fetch.respect_robots").widget).toBe("toggle");
  });

  it("covers every leaf of the default config", () => {
    const leaves: string[] = [];
    const walk = (o: object, p: string) => {
      for (const [k, v] of Object.entries(o) as [string, unknown][]) {
        const path = p ? `${p}.${k}` : k;
        const isLeaf =
          v === null ||
          typeof v !== "object" ||
          ["extra_headers", "composite_weights", "strategy_contexts", "endpoints"].includes(k) ||
          k.endsWith("_weights");
        if (isLeaf) leaves.push(path);
        else walk(v, path);
      }
    };
    walk(defaults, "");
    expect(fields.map((f) => f.path).sort()).toEqual(leaves.sort());
  });
});

describe("patching", () => {
  it("builds a nested patch of only the changed leaves", () => {
    const draft = setIn(setIn(defaults, "fetch.min_delay", 3), "pipelines.prioritize.workers", 2);
    expect(buildPatch(fields, draft, defaults)).toEqual({
      fetch: { min_delay: 3 },
      pipelines: { prioritize: { workers: 2 } },
    });
    expect(getIn(draft, "pipelines.filter.workers")).toBe(10);
  });

  it("sends a cleared nullable value as null", () => {
    const draft = setIn(setIn(defaults, "llm.max_tokens", 500), "llm.max_tokens", null);
    expect(buildPatch(fields, draft, defaults)).toEqual({});
    const saved = setIn(defaults, "llm.max_tokens", 500);
    expect(buildPatch(fields, setIn(saved, "llm.max_tokens", null), saved)).toEqual({ llm: { max_tokens: null } });
  });

  it("merges a patch as the backend does: a header left out is gone, a weight left out stays", () => {
    const settings = {
      fetch: { extra_headers: { "X-A": "1", "X-B": "2" } },
      nlp: { composite_weights: { a: 1, b: 2 } },
    };
    const patch = { fetch: { extra_headers: { "X-B": "2" } }, nlp: { composite_weights: { b: 3 } } };
    expect(withPatch(settings, patch)).toEqual({
      fetch: { extra_headers: { "X-B": "2" } },
      nlp: { composite_weights: { a: 1, b: 3 } },
    });
  });

  it("does not mutate its input", () => {
    const before = JSON.stringify(defaults);
    setIn(defaults, "fetch.min_delay", 9);
    expect(JSON.stringify(defaults)).toBe(before);
  });
});

describe("effect hint", () => {
  it("carries the plain-language effect line of a field", () => {
    const tiny = {
      type: "object",
      properties: {
        embeddings: {
          type: "object",
          properties: {
            flush_threshold: {
              type: "integer",
              ui_section: "Embeddings",
              ui_unit: "links",
              ui_effect: "Lower flushes sooner.",
            },
            model_name: { type: "string", ui_section: "Embeddings" },
          },
        },
      },
    };
    const [threshold, model] = buildFields(tiny);
    expect(threshold).toMatchObject({ effect: "Lower flushes sooner.", unit: "links" });
    expect(model?.effect).toBeUndefined();
  });
});

describe("validation and search", () => {
  it("applies the schema bounds", () => {
    const w = fieldAt("pipelines.filter.workers");
    expect(validateField(w, 0)).toMatch(/At least 1/);
    expect(validateField(w, 100)).toMatch(/At most 64/);
    expect(validateField(w, 1.5)).toMatch(/whole number/);
    expect(validateField(w, 10)).toBeNull();
    expect(validateField(fieldAt("llm.max_tokens"), null)).toBeNull();
    expect(validateField(fieldAt("fetch.min_delay"), "")).toBe("Required");
  });

  it("refuses the minimum itself where the schema wants more than it", () => {
    const interval = fieldAt("embeddings.flush_interval_seconds");
    expect(validateField(interval, 0)).toBe("More than 0");
    expect(validateField(interval, 0.5)).toBeNull();
    expect(validateField(fieldAt("fetch.min_delay"), 0)).toBeNull();
  });

  it("groups by section and searches names and descriptions", () => {
    const sections = groupBySection(fields).map(([s]) => s);
    expect(sections).toEqual(expect.arrayContaining(["Fetch", "Pipelines", "Retries", "Scoring cascade", "LLM"]));
    expect(fields.filter((f) => matches(f, "user-agent")).map((f) => f.path)).toContain("fetch.user_agent");
    expect(fields.filter((f) => matches(f, "zzzz"))).toHaveLength(0);
  });
});

describe("schemaGaps", () => {
  it("is empty for a current schema", () => {
    const current = { ...schema, ui_glossary: { backoff: "x" } };
    const withEffect = fields.map((f) => (f.path === "fetch.min_delay" ? { ...f, effect: "x" } : f));
    expect(schemaGaps(current, withEffect)).toEqual([]);
  });
  it("names what a stale server lacks", () => {
    const withoutGlossary = { ...schema, ui_glossary: undefined };
    const withoutAnnotations = fields.map((f) => ({ ...f, pair: undefined, effect: undefined }));
    expect(schemaGaps(withoutGlossary, withoutAnnotations)).toEqual(["the glossary", "range pairs", "effect lines"]);
  });
});

describe("errorsByField", () => {
  it("puts a server error on the field whose path it names", () => {
    expect(errorsByField(fields, [{ path: "pipelines.filter.workers", message: "Too many." }])).toEqual({
      "pipelines.filter.workers": "Too many.",
    });
  });

  it("puts an error about one entry of a map on the map's field, naming the entry", () => {
    const problems = [{ path: "providers.endpoints.openai", message: "Must start with https://." }];
    expect(errorsByField(fields, problems)).toEqual({
      "providers.endpoints": "openai: Must start with https://.",
    });
  });

  it("keeps an error that matches no field under its own path", () => {
    expect(errorsByField(fields, [{ path: "bogus", message: "Unknown setting." }])).toEqual({
      bogus: "Unknown setting.",
    });
  });
});

describe("changedSections", () => {
  it("names each section with a changed field, in the order given", () => {
    const fields = [
      settingField({ path: "fetch.min_delay", section: "Fetch" }),
      settingField({ path: "scoring_cascade.high_score_llm_fraction", section: "Scoring cascade" }),
    ];
    const patch = { fetch: { min_delay: 2 }, scoring_cascade: { high_score_llm_fraction: 0.1 } };
    expect(changedSections(fields, patch, ["Scoring cascade", "Fetch"])).toEqual(["Scoring cascade", "Fetch"]);
    expect(changedSections(fields, { fetch: { min_delay: 2 } })).toEqual(["Fetch"]);
    expect(changedSections(fields, {})).toEqual([]);
  });
});
