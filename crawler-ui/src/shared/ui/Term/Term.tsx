import type { ReactNode } from "react";

import { Hint } from "../Hint/Hint";
import { GlossaryContext, useGlossaryDefinitions, type GlossaryDefinitions } from "./glossaryContext";

export interface GlossaryProviderProps {
  definitions: GlossaryDefinitions;
  children: ReactNode;
}

/**
 * Hands the glossary to every Term below it. The container that loads the glossary renders
 * this; Term itself never fetches (ARCH-4).
 */
export function GlossaryProvider({ definitions, children }: GlossaryProviderProps) {
  return <GlossaryContext.Provider value={definitions}>{children}</GlossaryContext.Provider>;
}

export interface TermProps {
  /** The glossary term, in any case: "Seed page" finds "seed page". */
  term: string;
  /** The words shown, when they differ from the term ("seed pages"). */
  children?: ReactNode;
}

/**
 * A glossary word (NAME-4) that explains itself on hover, focus or tap. A word the glossary
 * does not have is plain text.
 */
export function Term({ term, children }: TermProps) {
  const definitions = useGlossaryDefinitions();
  const definition = definitions[term.toLowerCase()];
  const shown = children ?? term;
  if (definition === undefined) return <>{shown}</>;
  return <Hint text={definition}>{shown}</Hint>;
}
