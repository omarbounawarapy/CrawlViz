// Behaviour behind the persona rerun findings (docs/config-persona-findings.md, rows 37-53).
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import defaults from "./fixtures/defaults.json";
import { changedSections, buildFields } from "./settingsFields";
import { presetChanges, changesMarkdown } from "./presetModel";
import { STAGE_NAMES, stageName } from "./pipelineNames";

afterEach(cleanup);

const fraction = {
  path: "scoring_cascade.high_score_llm_fraction",
  section: "Scoring cascade",
  widget: "slider",
  minimum: 0,
  maximum: 1,
  unit: "",
};
const minDelay = { path: "fetch.min_delay", section: "Fetch", widget: "number", unit: "s" };

describe("saved-state banner", () => {
  it("names each section with a changed field, in the order given", () => {
    const fields = [minDelay, fraction];
    const patch = { fetch: { min_delay: 2 }, scoring_cascade: { high_score_llm_fraction: 0.1 } };
    expect(changedSections(fields, patch, ["Scoring cascade", "Fetch"])).toEqual(["Scoring cascade", "Fetch"]);
    expect(changedSections(fields, { fetch: { min_delay: 2 } })).toEqual(["Fetch"]);
    expect(changedSections(fields, {})).toEqual([]);
  });
});

describe("preset and goal diffs", () => {
  it("shows a 0-1 fraction as a percentage, as the control draws it", () => {
    const [change] = presetChanges(
      { scoring_cascade: { high_score_llm_fraction: 0.1 } },
      { scoring_cascade: { high_score_llm_fraction: 0.3 } },
      [fraction],
    );
    expect(change.fromText).toBe("30 %");
    expect(change.toText).toBe("10 %");
  });

  it("shows the NLP and LLM biases as the one share slider they are", () => {
    const current = { priority: { nlp_bias: 60, llm_bias: 40 } };
    const changes = presetChanges({ priority: { nlp_bias: 85, llm_bias: 15 } }, current);
    expect(changes).toHaveLength(1);
    expect(changes[0].fromText).toBe("NLP 60 % · LLM 40 %");
    expect(changes[0].toText).toBe("NLP 85 % · LLM 15 %");
  });

  it("drops the share change when the ratio is unchanged", () => {
    const current = { priority: { nlp_bias: 60, llm_bias: 40 } };
    expect(presetChanges({ priority: { nlp_bias: 6, llm_bias: 4 } }, current)).toEqual([]);
  });

  it("names pipeline stages as the Pipelines table does", () => {
    const [change] = presetChanges({ pipelines: { fetch: { workers: 2 } } }, { pipelines: { fetch: { workers: 4 } } });
    expect(change.label).toBe("Pipelines › Fetch › Workers");
  });

  it("writes the same percentages into the Markdown export", () => {
    const md = changesMarkdown(
      { scoring_cascade: { high_score_llm_fraction: 0.1 } },
      { scoring_cascade: { high_score_llm_fraction: 0.3 } },
      "Exported",
      [fraction],
    );
    expect(md).toContain("default 30 %, changed to 10 %");
  });
});

describe("stage names", () => {
  it("gives the diagram and the table one name per stage", () => {
    expect(STAGE_NAMES.fetch).toBe("Fetch");
    expect(stageName("prioritize")).toBe("Order queue");
    expect(stageName("unknown_stage")).toBe("unknown stage");
  });

  it("names every pipeline the backend defaults carry", () => {
    for (const key of Object.keys(defaults.pipelines)) expect(STAGE_NAMES).toHaveProperty(key);
    expect(stageName("debug_log")).toBe("Debug trace");
  });
});

describe("the all-advanced section", () => {
  it("is named as advanced rather than empty", async () => {
    const { default: SettingsEditor } = await import("./editor/SettingsEditor");
    const schema = (await import("./fixtures/schema.json")).default;
    const fields = buildFields(schema).map((f) => ({ ...f, advanced: true }));
    render(
      <SettingsEditor
        fields={fields}
        draft={defaults}
        defaults={defaults}
        saved={defaults}
        onChange={() => {}}
        section={fields[0].section}
        sectionOrder={[]}
      />,
    );
    expect(screen.getByText(new RegExp(`Every setting in ${fields[0].section} is advanced`))).toBeTruthy();
  });
});
