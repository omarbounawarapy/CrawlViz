/** The words of the prompt studio. */
import { formatCount, plural } from "../../../shared/lib";

export const promptMessages = {
  same: "Same as the built-in wording.",
  diffCaption: "Difference from the built-in wording. Added lines start with plus, removed lines with minus.",
  size: (characters: number, tokens: number) =>
    `${formatCount(characters)} ${plural(characters, "character", "characters")}, about ${formatCount(tokens)} ${plural(tokens, "token", "tokens")}`,
  showChanges: "Show changes",
  restore: "Restore built-in",
  restoreName: (title: string) => `Restore built-in ${title}`,
  system: "System prompt",
  systemNote: "Who the model is and what it must return. First thing it reads.",
  rules: "Rules",
  rulesNote: "The scoring rules, placed after the candidate links.",
  focuses: "Scoring focus wording",
  focusesNote:
    "One sentence per scoring focus that tilts how the model scores. These are the LLM's focuses, not the priority strategies on the Priority page. Each blueprint picks one focus with its scoring strategy (scoring.strategy).",
  focusTabs: "Scoring focuses",
  focus: (name: string) => `Wording for the ${name} focus`,
  focusNote: "Soft bias added to the context block.",
  fixed: "Fixed parts",
  locked: " (locked)",
  failed: (reason: string) => `Preview unavailable: ${reason}`,
  full: (isShown: boolean) => (isShown ? "Hide the full prompt" : "Show the full prompt"),
  fullPreview: "Full prompt preview",
  fullSize: (tokens: number) => `about ${formatCount(tokens)} tokens for 3 sample links`,
} as const;
