import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { settingField } from "../fixtures/settingField";
import SettingsEditor from "./SettingsEditor";

describe("settings editor", () => {
  it("moves the NLP and LLM shares together, so they add up to 100", () => {
    const bias = (key: string, pair: string) =>
      settingField({ path: `priority.${key}`, topKey: "priority", title: key, widget: "split", pair, minimum: 0 });
    const fields = [bias("nlp_bias", "llm_bias"), bias("llm_bias", "nlp_bias")];
    const draft = { priority: { nlp_bias: 60, llm_bias: 40 } };
    const onChange = vi.fn();
    render(<SettingsEditor fields={fields} draft={draft} defaults={draft} saved={draft} onChange={onChange} />);
    const share = screen.getByRole<HTMLInputElement>("slider");
    expect(share.value).toBe("40");
    fireEvent.change(share, { target: { value: "75" } });
    expect(onChange.mock.calls).toEqual([
      ["priority.nlp_bias", 25],
      ["priority.llm_bias", 75],
    ]);
  });

  it("names a section whose settings are all advanced, rather than showing it empty", () => {
    const fields = [settingField({ path: "nlp.eps", section: "NLP", advanced: true })];
    const values = { nlp: { eps: 1 } };
    render(
      <SettingsEditor
        fields={fields}
        draft={values}
        defaults={values}
        saved={values}
        onChange={vi.fn()}
        section="NLP"
      />,
    );
    expect(screen.getByText("Every setting in NLP is advanced. Turn on Advanced to see them.")).toBeTruthy();
  });
});
