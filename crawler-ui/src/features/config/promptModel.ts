/** Pure helpers for the prompt studio. */

const CHARS_PER_TOKEN = 4;

export const STRATEGY_HELP: Partial<Record<string, string>> = {
  TOPICAL: "Stay on the subject. Best when you want pages that are about the target itself.",
  PATHFINDING: "Reward stepping stones. Best when the target sits a few clicks inside a site.",
  EXPLORATION: "Reward variety. Best early in a crawl, or to map an unfamiliar area.",
  GOAL_ORIENTED: "Reward links that help finish a concrete objective.",
  DENSITY_FOCUSED: "Reward content-rich pages such as definitions and explanations.",
  UNCERTAINTY_BIASED: "Reward ambiguous links that may open a new semantic area.",
};

/** Rough token count (about four characters per token in English). */
export const estimateTokens = (text: string): number => Math.ceil(text.length / CHARS_PER_TOKEN);

export interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
}

/** `lengths[i][j]` is the longest common subsequence of `before` from line i and `after` from line j. */
function commonLengths(before: string[], after: string[]): number[][] {
  const lengths = [...before, ""].map(() => [...after, ""].map(() => 0));
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      const row = lengths[i] ?? [];
      const below = lengths[i + 1] ?? [];
      row[j] = before[i] === after[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  return lengths;
}

/** Line diff of `before` against `after`, from the longest common subsequence of their lines. */
export function lineDiff(before = "", after = ""): DiffLine[] {
  const old = before.split("\n");
  const fresh = after.split("\n");
  const lengths = commonLengths(old, fresh);
  const lines: DiffLine[] = [];
  let i = 0;
  for (const [j, text] of fresh.entries()) {
    // Old lines go first while dropping them keeps as much in common as keeping them would.
    while (i < old.length && old[i] !== text && (lengths[i + 1]?.[j] ?? 0) >= (lengths[i]?.[j + 1] ?? 0)) {
      lines.push({ kind: "del", text: old[i] ?? "" });
      i++;
    }
    const isSame = i < old.length && old[i] === text;
    lines.push({ kind: isSame ? "same" : "add", text });
    if (isSame) i++;
  }
  return [...lines, ...old.slice(i).map((text): DiffLine => ({ kind: "del", text }))];
}
