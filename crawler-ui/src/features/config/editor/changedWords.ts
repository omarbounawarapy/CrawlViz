/** How an editor calls a value that was changed in it, and why that value counts. */
export interface ChangedWords {
  label: string;
  hint: (saved: string) => string;
}

/** The words of the Configuration page, where a change waits to be saved. */
export const UNSAVED: ChangedWords = {
  label: "unsaved",
  hint: (saved) => `Not saved yet. Crawls still use the saved value: ${saved}.`,
};
