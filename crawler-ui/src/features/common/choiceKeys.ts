import type { KeyboardEvent } from "react";

// Arrow keys move through a row of radio-style choices (Tab leaves the group, as in the WAI pattern).
const STEPS: Readonly<Partial<Record<string, number>>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Index an arrow key moves to from `index` in a list of `count` choices; null for any other key. */
export function nextChoice(
  event: Pick<KeyboardEvent, "key" | "preventDefault">,
  index: number,
  count: number,
): number | null {
  const step = STEPS[event.key];
  if (step === undefined) return null;
  event.preventDefault();
  return (index + step + count) % count;
}
