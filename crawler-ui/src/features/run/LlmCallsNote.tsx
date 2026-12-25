import type { LlmCallCount } from "./api";
import { callMessages as copy } from "./messages";
import styles from "./RepeatedRunNote.module.css";

/** How much of its LLM call limit the running crawl has used. */
export function LlmCallsNote({ calls: { used, limit, refused } }: { calls: LlmCallCount }) {
  return (
    <p className={styles.calls}>
      {limit === null ? copy.uncapped(used) : copy.capped(used, limit)}
      {refused > 0 && ` ${copy.refused(refused)}`}
    </p>
  );
}
