import type { SettingField } from "../settingsFields";
import { getIn, type SettingsValues } from "../settingsValues";
import type { ChangedWords } from "./changedWords";

/** The values an editor works on; whoever draws it owns the draft. */
export interface EditorValues {
  draft: SettingsValues;
  defaults: SettingsValues;
  /** What the editor started from. */
  saved: SettingsValues;
  onChange: (path: string, value: unknown) => void;
  /** What the server found wrong, by setting. */
  errors?: Partial<Record<string, string>>;
  changedWords?: ChangedWords;
}

/** One setting's value in the draft, the defaults and the saved settings. */
export const valuesOf = ({ path }: SettingField, { draft, defaults, saved }: EditorValues) => ({
  value: getIn(draft, path),
  defaultValue: getIn(defaults, path),
  saved: getIn(saved, path),
});
