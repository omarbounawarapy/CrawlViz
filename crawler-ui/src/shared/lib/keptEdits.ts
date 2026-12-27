/** Unsaved edits that outlive their page: the reader can look something up elsewhere and come back. */
export interface KeptEdits<Edits> {
  read: () => Edits | null;
  /** Null once they are saved or dropped. */
  write: (edits: Edits | null) => void;
}

/** Every page's edits, by the store that keeps them. */
const kept = new Map<object, unknown>();

const warn = (event: BeforeUnloadEvent) => {
  event.preventDefault();
};

/** The browser asks before the tab is closed while there is anything to lose, whichever page is open. */
function updateWarning() {
  if (kept.size > 0) window.addEventListener("beforeunload", warn);
  else window.removeEventListener("beforeunload", warn);
}

/** Made once per kind of edit, outside its components. */
export function createKeptEdits<Edits>(): KeptEdits<Edits> {
  const store: KeptEdits<Edits> = {
    read: () => (kept.get(store) as Edits | undefined) ?? null,
    write: (edits) => {
      if (edits === null) kept.delete(store);
      else kept.set(store, edits);
      updateWarning();
    },
  };
  return store;
}

/** Drops every page's edits. For tests, which share the page between cases. */
export function dropKeptEdits(): void {
  kept.clear();
  updateWarning();
}
