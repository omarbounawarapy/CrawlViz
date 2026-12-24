import { formatCount } from "../../shared/lib";
import type { LlmCallCount } from "./api";
import styles from "./RepeatedRunNote.module.css";

/** How much of its LLM call limit the running crawl has used. */
export function LlmCallsNote({ calls }: { calls: LlmCallCount }) {
  const used = formatCount(calls.used);
  return (
    <p className={styles.calls}>
      {calls.limit === null
        ? `LLM calls so far: ${used}. No cap is set.`
        : `LLM calls: ${used} of ${formatCount(calls.limit)}.`}
      {calls.refused > 0 &&
        ` ${formatCount(calls.refused)} calls were refused once the cap was reached; those links were scored on NLP alone.`}
    </p>
  );
}
