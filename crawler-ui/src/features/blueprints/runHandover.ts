// "Run this one" on the blueprints page picks the blueprint the Run page opens with.
const HANDOVER_KEY = "crawlviz.run.blueprint";

export function saveRunHandover(name: string): void {
  try {
    sessionStorage.setItem(HANDOVER_KEY, name);
  } catch {
    /* storage unavailable: Run opens on its default */
  }
}

/** The blueprint handed over, or null; it is handed over once. */
export function takeRunHandover(): string | null {
  try {
    const name = sessionStorage.getItem(HANDOVER_KEY);
    sessionStorage.removeItem(HANDOVER_KEY);
    return name;
  } catch {
    return null; // storage unavailable
  }
}
