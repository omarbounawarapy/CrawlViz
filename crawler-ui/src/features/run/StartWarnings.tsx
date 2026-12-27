import type { StartCheck } from "./api";
import { warningMessages as copy } from "./messages";
import styles from "./StartWarnings.module.css";

export interface StartWarningsProps {
  check: StartCheck;
  /** LLM calls the crawl would make if nothing capped them; null when not known or none are made. */
  expectedCalls: number | null;
}

/** What to know before the start: what would refuse it, and what is larger than the safe defaults. */
export function StartWarnings({ check, expectedCalls }: StartWarningsProps) {
  const large = check.limits.filter((limit) => limit.value > limit.safe_value);
  const cap = check.llm_call_limit;
  const overCap = expectedCalls !== null && cap !== null && expectedCalls > cap;
  const noCap =
    expectedCalls !== null && cap === null && check.llm_token_limit === null && check.llm_cost_limit_usd === null;
  if (check.problems.length === 0 && large.length === 0 && !overCap && !noCap) return null;
  return (
    <section aria-label={copy.region} className={styles.warnings}>
      {check.problems.map((problem) => (
        <p key={problem} className={styles.problem}>
          {problem}
        </p>
      ))}
      {large.length > 0 && (
        <>
          <p>{copy.large}</p>
          <ul>
            {large.map((limit) => (
              <li key={limit.name}>{copy.limit(limit)}</li>
            ))}
          </ul>
        </>
      )}
      {overCap && <p>{copy.overCap(expectedCalls, cap)}</p>}
      {noCap && <p>{copy.noCap(expectedCalls)}</p>}
    </section>
  );
}
