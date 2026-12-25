import { editorMessages as copy } from "../messages";
import { shown } from "../presetModel";
import { sameValue } from "../settingsValues";
import { Badge } from "./Badge";
import { UNSAVED, type ChangedWords } from "./changedWords";

export interface ValueSourceProps {
  value: unknown;
  /** What the editor started from: the saved settings, or the running crawl's. */
  saved: unknown;
  defaultValue: unknown;
  changedWords?: ChangedWords;
}

/** A row that edits two settings has a list of two values. */
const words = (value: unknown): string => (Array.isArray(value) ? value.map(shown).join(copy.valueJoin) : shown(value));

/** Where a setting's value comes from: the built-in default, the saved settings, or this editor. */
export function ValueSource({ value, saved, defaultValue, changedWords = UNSAVED }: ValueSourceProps) {
  if (!sameValue(value, saved)) return <Badge hint={changedWords.hint(words(saved))}>{changedWords.label}</Badge>;
  if (!sameValue(value, defaultValue)) return <Badge hint={copy.savedHint(words(defaultValue))}>{copy.saved}</Badge>;
  // No hint here: it would add a stop for the keyboard to nearly every row.
  return <Badge>{copy.isDefault}</Badge>;
}
