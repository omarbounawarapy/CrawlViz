/**
 * The glossary comes from the backend schema (`ui_glossary`). Pages that already fetched the
 * schema prime it; otherwise the first Term that renders fetches it.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { GlossaryDefinitions } from "../../shared/ui";
import { fetchConfigSchema } from "./api";

const NO_GLOSSARY: GlossaryDefinitions = {};

let loaded: GlossaryDefinitions | null = null;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function replaceGlossary(glossary: GlossaryDefinitions | null) {
  loaded = glossary;
  for (const listener of listeners) listener();
}

export function primeGlossary(glossary: GlossaryDefinitions | undefined): void {
  if (glossary) replaceGlossary(glossary);
}

function loadGlossary(): void {
  if (loaded || pending) return;
  pending = fetchConfigSchema()
    .then(({ ui_glossary }) => {
      primeGlossary(ui_glossary ?? NO_GLOSSARY);
    })
    .catch(() => {
      // The words then show without definitions; the next Term that mounts tries again.
      pending = null;
    });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The glossary as { term: definition }; one shared empty object until it has loaded. */
export function useGlossary(): GlossaryDefinitions {
  const glossary = useSyncExternalStore(subscribe, () => loaded);
  useEffect(loadGlossary, []);
  return glossary ?? NO_GLOSSARY;
}

/** Test helper: forget what was primed. */
export function resetGlossaryForTests(): void {
  pending = null;
  replaceGlossary(null);
}
