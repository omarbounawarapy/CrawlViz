/** The blueprint that is open in the editor, as a form or as JSON, with its unsaved changes. */
import { DEFAULT_BLUEPRINT, type BlueprintFile } from "./blueprintFormat";
import { blueprintToForm, formToBlueprint, type BlueprintFormState } from "./blueprintForm";
import type { StepId } from "./blueprintSteps";
import { problemMessages } from "./messages";
import { parseBlueprint } from "./parseBlueprint";
import { validateBlueprint, validateForm, type BlueprintProblem } from "./validateBlueprint";

export type EditorTab = "form" | "json";

export interface EditorDraft {
  /** The file it was opened from, or null for a blueprint that is not saved yet. */
  file: string | null;
  /** What to call a blueprint that is not saved yet. */
  newName: string;
  tab: EditorTab;
  step: StepId;
  /** Current while the form is shown; `json` is current in the other view. */
  form: BlueprintFormState;
  json: string;
  /** The saved blueprint as JSON, to tell whether there are changes. */
  baseline: string;
}

const pretty = (blueprint: BlueprintFile) => JSON.stringify(blueprint, null, 2);

function draftOf(file: string | null, blueprint: BlueprintFile): EditorDraft {
  const form = blueprintToForm(blueprint);
  // As the form would write it, so that opening a blueprint is not a change to it.
  const json = pretty(formToBlueprint(form));
  return { file, newName: "", tab: "form", step: "about", form, json, baseline: json };
}

export const newDraft = () => draftOf(null, DEFAULT_BLUEPRINT);
export const openedDraft = (file: string, blueprint: BlueprintFile) => draftOf(file, blueprint);

/**
 * The blueprint as it stands.
 *
 * @throws {Error} when the JSON view holds something that is not a blueprint.
 */
export const blueprintOf = ({ tab, form, json }: EditorDraft): BlueprintFile =>
  tab === "form" ? formToBlueprint(form) : parseBlueprint(json);

/** Whether closing the draft would lose something. */
export function isDirty(draft: EditorDraft): boolean {
  if (draft.file === null && draft.newName.trim() !== "") return true;
  try {
    return pretty(blueprintOf(draft)) !== draft.baseline;
  } catch {
    return true; // JSON that cannot be read was typed here
  }
}

/** The draft in its other view. @throws {Error} as `blueprintOf` does. */
export function inTab(draft: EditorDraft, tab: EditorTab): EditorDraft {
  if (tab === draft.tab) return draft;
  if (tab === "json") return { ...draft, tab, json: pretty(formToBlueprint(draft.form)) };
  const form = blueprintToForm(parseBlueprint(draft.json));
  const baseline = isDirty(draft) ? draft.baseline : pretty(formToBlueprint(form));
  return { ...draft, tab, form, baseline };
}

/** The draft once `blueprint` was saved as `file`; what was typed meanwhile stays a change. */
export const savedDraft = (draft: EditorDraft, file: string, blueprint: BlueprintFile): EditorDraft => ({
  ...draft,
  file,
  baseline: pretty(blueprint),
});

/** What to fix before saving. @throws {Error} as `blueprintOf` does. */
export function problemsIn(draft: EditorDraft): BlueprintProblem[] {
  const problems = draft.tab === "form" ? validateForm(draft.form) : validateBlueprint(blueprintOf(draft));
  const isNamed = draft.file !== null || draft.newName.trim() !== "";
  return isNamed ? problems : [{ id: "bp-file-name", message: problemMessages.fileName }, ...problems];
}

/** The file name a new blueprint is saved under. */
export function fileNameOf({ newName }: EditorDraft): string {
  const name = newName.trim();
  return name.endsWith(".json") ? name : `${name}.json`;
}
