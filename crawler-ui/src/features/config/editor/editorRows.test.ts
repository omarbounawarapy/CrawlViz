import { describe, expect, it } from "vitest";
import { settingField } from "../fixtures/settingField";
import { editorRows, emptyReason, visibleSections, type EditorView } from "./editorRows";

const delay = settingField({ path: "fetch.min_delay", title: "Min delay", section: "Fetch" });
const agent = settingField({ path: "fetch.user_agent", title: "User agent", section: "Fetch", advanced: true });
const low = settingField({ path: "cascade.low", widget: "range", pair: "high", section: "Cascade" });
const high = settingField({ path: "cascade.high", widget: "range", pair: "low", section: "Cascade" });
const fields = [delay, agent, low, high];

const view = (parts: Partial<EditorView> = {}): EditorView => ({
  ...{ query: "", showAdvanced: false, sectionOrder: [], hiddenPaths: [] },
  ...parts,
});
const shown = (parts: Partial<EditorView>) =>
  visibleSections(fields, view(parts)).map(([name, members]) => [name, members.map(({ path }) => path)]);

describe("visibleSections", () => {
  it("shows the open section without its advanced and hidden settings", () => {
    expect(shown({ section: "Fetch" })).toEqual([["Fetch", ["fetch.min_delay"]]]);
    expect(shown({ section: "Fetch", showAdvanced: true, hiddenPaths: ["fetch.min_delay"] })).toEqual([
      ["Fetch", ["fetch.user_agent"]],
    ]);
  });

  it("searches every section, advanced and hidden settings included", () => {
    expect(shown({ section: "Cascade", query: "agent", hiddenPaths: ["fetch.user_agent"] })).toEqual([
      ["Fetch", ["fetch.user_agent"]],
    ]);
  });

  it("says why there is nothing to show", () => {
    expect(emptyReason([agent], view({ section: "Fetch" }))).toMatch(/Every setting in Fetch is advanced/);
    expect(emptyReason(fields, view({ query: "zzz" }))).toMatch(/No setting matches “zzz”/);
    expect(emptyReason([], view({ section: "Fetch" }))).toBe("Nothing to show in this section.");
  });
});

describe("editorRows", () => {
  it("draws the two ends of a range as one row", () => {
    expect(editorRows([low, high], undefined)).toEqual([{ kind: "range", field: low, pair: { low, high } }]);
  });

  it("puts a heading above the first row of each group, and what no group names last", () => {
    const groups = [{ title: "Identity", hint: "Who asks.", paths: ["fetch.user_agent"] }];
    const rows = editorRows([delay, agent], groups);
    expect(rows.map(({ field, heading }) => [field.path, heading?.title])).toEqual([
      ["fetch.user_agent", "Identity"],
      ["fetch.min_delay", "Other settings"],
    ]);
  });
});
