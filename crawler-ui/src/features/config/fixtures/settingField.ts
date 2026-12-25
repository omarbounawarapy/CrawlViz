import type { SettingField } from "../settingsFields";

/** A setting for a test, with the parts that matter to it. */
export function settingField(parts: Partial<SettingField>): SettingField {
  const key = parts.path?.split(".").at(-1) ?? "setting";
  return {
    ...{ path: `test.${key}`, key, topKey: "test", group: null, title: "Setting", description: "" },
    ...{ nullable: false, widget: "number", apply: "next_run", advanced: false, section: "Test" },
    ...parts,
  };
}
