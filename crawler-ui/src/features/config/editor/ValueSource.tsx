import { Hint } from "../../shared/ui";
import { UNSAVED, type ChangedWords } from "./changedWords";
import { sameValue } from "./settingsValues";
import { shown } from "./presetModel";
import { badgeStyle } from "./settingsStyle";

export interface ValueSourceProps {
  value: unknown;
  /** What the editor started from: the saved settings, or the running crawl's. */
  saved: unknown;
  defaultValue: unknown;
  changedWords?: ChangedWords | undefined;
}

const words = (value: unknown): string => (Array.isArray(value) ? value.map(shown).join(" and ") : shown(value));

/** Where a setting's value comes from: the built-in default, the saved settings, or this editor. */
export function ValueSource({ value, saved, defaultValue, changedWords = UNSAVED }: ValueSourceProps) {
  if (!sameValue(value, saved)) {
    return (
      <Hint text={changedWords.hint(words(saved))}>
        <span style={badgeStyle}>{changedWords.label}</span>
      </Hint>
    );
  }
  if (!sameValue(value, defaultValue)) {
    return (
      <Hint text={`Saved on the Configuration page. The built-in default is ${words(defaultValue)}.`}>
        <span style={badgeStyle}>saved</span>
      </Hint>
    );
  }
  // No hint here: it would add a stop for the keyboard to nearly every row.
  return <span style={badgeStyle}>default</span>;
}
