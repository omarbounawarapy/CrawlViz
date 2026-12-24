/** The words for how a crawl runs. */
import type { RunMode } from "./api";

export interface LlmName {
  provider: string | null;
  model: string | null;
}

const named = ({ provider, model }: LlmName) => [provider, model].filter(Boolean).join(", ");

/** A label for a crawl on screen: "Offline, scripted scores" "Recorded LLM answers" or "Live, groq, llama-3". */
export function modeLabel(mode: RunMode, llm: LlmName): string {
  if (mode === "offline") return "Offline, scripted scores";
  if (mode === "cached") return "Recorded LLM answers";
  const name = named(llm);
  return name ? `Live, ${name}` : "Live";
}

/** What starting a crawl will use, in a sentence. */
export function modeNote(mode: RunMode, llm: LlmName): string {
  if (mode === "offline") {
    return "Offline mode: pages come from a recorded site and a script makes up the scores. No key, no network and no cost; do not read the results as real.";
  }
  if (mode === "cached") {
    return "This fetches real pages, and takes the scores from the answers the run recorded.";
  }
  const name = named(llm);
  return `Live mode: this fetches real pages and calls ${name || "the blueprint's LLM"}.`;
}

/** The blueprint's provider and model, marked when an offline crawl will not use them. */
export const providerRow = (mode: RunMode | undefined, llm: LlmName) =>
  mode === "offline"
    ? `${named(llm)} (not used offline)`
    : mode === "cached"
      ? `${named(llm)}, from recorded answers`
      : named(llm);
