import { describe, it, expect } from "vitest";
import { DEFAULT_BLUEPRINT, blueprintToForm, formToBlueprint, validateBlueprint } from "./blueprintModel";

const topicErrors = (target_topic) =>
  validateBlueprint({ ...DEFAULT_BLUEPRINT, target_topic }).filter((e) => e.id === "bp-target_topic");

describe("validateBlueprint target topic", () => {
  it("asks for a topic when the field is empty or blank", () => {
    expect(topicErrors("")).toEqual([{ id: "bp-target_topic", message: "Target topic is required." }]);
    expect(topicErrors("   ")).toHaveLength(1);
  });

  it.each(["!!!", "...", "- / -", "   ?  "])("rejects %j, which has no letter, digit or underscore", (topic) => {
    const errors = topicErrors(topic);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toMatch(/letter or digit/);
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
const throughForm = (blueprint) => formToBlueprint(blueprintToForm(blueprint));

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
    const { profile_field_checklist: _all, ...extraction } = PROFILE;
    expect(blueprintToForm({ ...SAVED, extraction }).profileChecklist).toHaveLength(6);
    expect(validateBlueprint({ ...SAVED, extraction })).toEqual([]);
  });

  it("is told to keep a field when a profile keeps none", () => {
    const extraction = { ...PROFILE, profile_field_checklist: [] };
    expect(validateBlueprint({ ...SAVED, extraction }).map((error) => error.id)).toEqual(["bp-extraction"]);
  });

  it("drops the profile once fields are written by hand", () => {
    const form = { ...blueprintToForm({ ...SAVED, extraction: PROFILE }), extractionMode: "manual" };
    form.manualFields = [{ name: "title", selector: "//h1", fieldType: "scalar", exportType: "text", transforms: [] }];
    expect(Object.keys(formToBlueprint(form).extraction)).toEqual(["mode", "fields"]);
  });
});
