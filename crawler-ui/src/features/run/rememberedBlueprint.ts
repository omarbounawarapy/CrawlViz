const STORAGE_KEY = "crawlviz-run-blueprint";

/** The blueprint chosen last on the Run page; null when there is none or storage is blocked. */
export function rememberedBlueprint(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // the page then starts with the first blueprint
  }
}

export function rememberBlueprint(file: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, file);
  } catch (error) {
    console.warn("The chosen blueprint could not be remembered for the next visit.", error);
  }
}
