import { describe, it, expect } from "vitest";
import { changesMarkdown, presetChanges } from "./presetModel";
import { settingField } from "./fixtures/settingField";
import defaults from "./fixtures/defaults.json";

const cfg = (patch: Partial<typeof defaults> = {}) => structuredClone({ ...defaults, ...patch });

describe("changesMarkdown", () => {
  it("says so when nothing differs from the defaults", () => {
    const md = changesMarkdown(cfg(), defaults, "Exported 2026-10-16");
    expect(md).toContain("# Settings changed from defaults");
    expect(md).toContain("No setting differs from the built-in defaults.");
    expect(md).not.toContain("- ");
  });

  it("lists each changed setting with its default, grouped by section", () => {
    const current = cfg({ fetch: { ...defaults.fetch, min_delay: 2 } });
    const md = changesMarkdown(current, defaults, "Exported 2026-10-16");
    expect(md).toContain("One setting differs from the built-in defaults.");
    expect(md).toContain("## Fetch\n\n- Min delay: default 1, changed to 2");
  });

  it("counts several changes in the summary line", () => {
    const current = cfg({ fetch: { ...defaults.fetch, min_delay: 2, jitter_max: 9 } });
    const md = changesMarkdown(current, defaults, "Exported 2026-10-16");
    expect(md).toContain("2 settings differ from the built-in defaults.");
  });
});

describe("presetChanges", () => {
  it("names the extra headers but never their values, which can hold a password or a key", () => {
    const saved = { fetch: { extra_headers: { "X-Api-Key": "old-secret", "X-Team": "blue" } } };
    const draft = { fetch: { extra_headers: { "X-Api-Key": "new-secret", "X-Team": "blue", "X-New": "third" } } };
    const [change] = presetChanges(draft, saved);
    expect(change).toMatchObject({
      fromText: "X-Api-Key (value hidden), X-Team (value hidden)",
      toText: "X-Api-Key (new value, hidden), X-Team (value hidden), X-New (value hidden)",
    });
    expect(changesMarkdown(draft, saved, "Exported 2026-12-26")).not.toMatch(/secret|blue|third/);
  });

  it("shows a header that was taken out", () => {
    const [change] = presetChanges(
      { fetch: { extra_headers: {} } },
      { fetch: { extra_headers: { "X-Team": "blue" } } },
    );
    expect(change).toMatchObject({ path: "fetch.extra_headers", fromText: "X-Team (value hidden)", toText: "none" });
  });
});

const fraction = settingField({
  path: "scoring_cascade.high_score_llm_fraction",
  section: "Scoring cascade",
  widget: "slider",
  minimum: 0,
  maximum: 1,
});

describe("preset and goal diffs", () => {
  it("shows a 0-1 fraction as a percentage, as the control draws it", () => {
    const [change] = presetChanges(
      { scoring_cascade: { high_score_llm_fraction: 0.1 } },
      { scoring_cascade: { high_score_llm_fraction: 0.3 } },
      [fraction],
    );
    expect(change?.fromText).toBe("30 %");
    expect(change?.toText).toBe("10 %");
  });

  it("shows the NLP and LLM biases as the one share slider they are", () => {
    const current = { priority: { nlp_bias: 60, llm_bias: 40 } };
    const changes = presetChanges({ priority: { nlp_bias: 85, llm_bias: 15 } }, current);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.fromText).toBe("NLP 60 % · LLM 40 %");
    expect(changes[0]?.toText).toBe("NLP 85 % · LLM 15 %");
  });

  it("drops the share change when the ratio is unchanged", () => {
    const current = { priority: { nlp_bias: 60, llm_bias: 40 } };
    expect(presetChanges({ priority: { nlp_bias: 6, llm_bias: 4 } }, current)).toEqual([]);
  });

  it("names pipeline stages as the Pipelines table does", () => {
    const [change] = presetChanges({ pipelines: { fetch: { workers: 2 } } }, { pipelines: { fetch: { workers: 4 } } });
    expect(change?.label).toBe("Pipelines › Fetch › Workers");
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
