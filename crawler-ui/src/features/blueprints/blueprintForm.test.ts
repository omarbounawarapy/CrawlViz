import { describe, it, expect } from "vitest";
import { BLANK_FIELD, blueprintToForm, formToBlueprint } from "./blueprintForm";
import { DEFAULT_BLUEPRINT, type BlueprintFile } from "./blueprintFormat";
import { parseBlueprint } from "./parseBlueprint";
import { validateBlueprint, validateForm } from "./validateBlueprint";

const topicErrors = (target_topic: string) =>
  validateBlueprint({ ...DEFAULT_BLUEPRINT, target_topic }).filter((e) => e.id === "bp-target_topic");

describe("validateBlueprint target topic", () => {
  it("asks for a topic when the field is empty or blank", () => {
    expect(topicErrors("")).toEqual([{ id: "bp-target_topic", message: "Target topic is required." }]);
    expect(topicErrors("   ")).toHaveLength(1);
  });

  it.each(["!!!", "...", "- / -", "   ?  "])("rejects %j, which has no letter, digit or underscore", (topic) => {
    const errors = topicErrors(topic);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toMatch(/letter or digit/);
  });

  it.each(["type 2 diabetes", "糖尿病", "Диабет", "2024", "_", "C++"])("accepts %j", (topic) => {
    expect(topicErrors(topic)).toEqual([]);
  });
});

const SAVED = {
  owner: "a key the form does not know",
  blueprint_id: "bp",
  id: "run_1",
  target_topic: "tea",
  seeds: [{ url: "https://example.org/a", domain: "https://example.org", note: "kept" }],
  domains: { example: { base_url: "https://example.org", link_selector: ".//a", note: "kept" } },
  scoring: { strategy: "TOPICAL", params: { scoring_type: "groq", model_information: "m", temperature: 0 } },
  expansion: { style: "rich", num_descriptions: 5, llm_type: "groq", llm_model: "m", language: "fr" },
  extraction: {
    mode: "container",
    container: "//article",
    fields: { title: { selector: "//h1", type: "scalar", transform: [], export_type: "text" } },
  },
  stop_conditions: { max_nodes: 10, max_depth: 2, no_progress_timeout: 60, priority_strategy: "exploration" },
};
const PROFILE = {
  mode: "document",
  profile_mode: true,
  profile_id: "pubmed_standard",
  profile_field_checklist: ["title", "abstract"],
};
const throughForm = (blueprint: BlueprintFile) => formToBlueprint(blueprintToForm(blueprint));

describe("a blueprint opened in the form", () => {
  it("keeps what the form does not show", () => {
    const { stop_conditions: limits, ...rest } = throughForm(SAVED);
    const { stop_conditions: savedLimits, ...savedRest } = SAVED;
    expect(rest).toEqual(savedRest);
    expect(limits).toMatchObject(savedLimits);
    expect(validateBlueprint(SAVED)).toEqual([]);
  });

  it("gets the backend's limits where it sets none", () => {
    expect(throughForm(SAVED).stop_conditions.max_duration).toBe(3600);
    expect(throughForm({ ...SAVED, stop_conditions: { no_progress_timeout: 60 } }).stop_conditions).toMatchObject({
      max_nodes: 500,
      max_depth: 5,
    });
  });

  it("keeps its site profile, in the backend's words", () => {
    const blueprint = { ...SAVED, extraction: PROFILE };
    expect(throughForm(blueprint).extraction).toEqual(PROFILE);
    expect(validateBlueprint(blueprint)).toEqual([]);
  });

  it("means every field of a profile when it lists none", () => {
    const extraction = { ...PROFILE, profile_field_checklist: null };
    expect(blueprintToForm({ ...SAVED, extraction }).profileChecklist).toHaveLength(6);
    expect(validateBlueprint({ ...SAVED, extraction })).toEqual([]);
  });

  it("is told to keep a field when a profile keeps none", () => {
    const extraction = { ...PROFILE, profile_field_checklist: [] };
    expect(validateBlueprint({ ...SAVED, extraction }).map((error) => error.id)).toEqual(["bp-extraction"]);
  });

  it("drops the profile once fields are written by hand", () => {
    const form = {
      ...blueprintToForm({ ...SAVED, extraction: PROFILE }),
      extractionMode: "manual" as const,
      manualFields: [{ ...BLANK_FIELD, name: "title", selector: "//h1" }],
    };
    expect(Object.keys(formToBlueprint(form).extraction)).toEqual(["mode", "fields"]);
  });
});

describe("the form before it is saved", () => {
  const form = blueprintToForm(SAVED);

  it("asks for a number where a box was emptied, instead of saving 0", () => {
    const problems = validateForm({ ...form, maxNodes: "", noProgressTimeout: "", numDescriptions: "" });
    expect(problems.map(({ id }) => id)).toEqual(["bp-num-descriptions", "bp-max_nodes", "bp-no_progress_timeout"]);
  });

  it("names a field without a name, and one whose name is taken, instead of dropping it", () => {
    const [title = BLANK_FIELD] = form.manualFields;
    const idsWith = (field: typeof title) =>
      validateForm({ ...form, manualFields: [title, field] }).map(({ id }) => id);
    expect(idsWith({ ...title, name: " " })).toEqual(["bp-field-1-name"]);
    expect(idsWith({ ...title, name: "title " })).toEqual(["bp-field-1-name"]);
  });

  it("refuses a starting page whose domain is not listed, which the crawl could not start from", () => {
    const seeds = [{ url: "https://example.org/a", domain: "example" }];
    expect(validateForm({ ...form, seeds }).map(({ id }) => id)).toEqual(["bp-seed-0-domain"]);
  });

  it("asks for the setting of a transform", () => {
    const [title = BLANK_FIELD] = form.manualFields;
    const manualFields = [{ ...title, transforms: [{ type: "truncate", paramValue: "" }] }];
    expect(validateForm({ ...form, manualFields })).toEqual([
      { id: "bp-field-0-selector", message: "Field title, transform 1: truncate needs a value for max length." },
    ]);
  });
});

describe("a blueprint written as JSON", () => {
  it.each([
    ["null", /is an object/],
    ["[]", /is an object/],
    ['{"seeds": 5}', /"seeds" is a list/],
    ['{"domains": {"a": 1}}', /"domains"/],
    ['{"extraction": {"fields": {"a": {"transform": "strip"}}}}', /"transform"/],
    ['{"scoring": "TOPICAL"}', /"scoring"/],
    ["{", /JSON/],
  ])("is refused with a reason: %s", (json, reason) => {
    expect(() => parseBlueprint(json)).toThrow(reason);
  });

  it("may leave parts out, which are then asked for", () => {
    expect(validateBlueprint(parseBlueprint("{}")).length).toBeGreaterThan(5);
  });
});
