import { formatCount, formatDuration } from "../../shared/lib";
import type { CrawlLimit, StartCheck } from "./api";
import styles from "./StartWarnings.module.css";

const MS_PER_SECOND = 1000;

const LIMIT_WORDS: Record<CrawlLimit["name"], { label: string; show: (value: number) => string }> = {
  max_nodes: { label: "Pages", show: formatCount },
  max_depth: { label: "Links away from a seed page", show: formatCount },
  max_duration: { label: "Time", show: (seconds) => formatDuration(seconds * MS_PER_SECOND) },
};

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
    <section aria-label="Before you start" className={styles.warnings}>
      {check.problems.map((problem) => (
        <p key={problem} className={styles.problem}>
          {problem}
        </p>
      ))}
      {large.length > 0 && (
        <>
          <p>This crawl may go further than the safe defaults. To make it smaller, edit its blueprint.</p>
          <ul>
            {large.map(({ name, value, safe_value: safe }) => (
              <li key={name}>
                {LIMIT_WORDS[name].label}: up to {LIMIT_WORDS[name].show(value)} (safe default{" "}
                {LIMIT_WORDS[name].show(safe)})
              </li>
            ))}
          </ul>
        </>
      )}
      {overCap && (
        <p>
          It could use about {formatCount(expectedCalls)} LLM calls, and a crawl may make {formatCount(cap)}. Links
          found after that are scored without the LLM.
        </p>
      )}
      {noCap && <p>It could use about {formatCount(expectedCalls)} LLM calls, and no limit is set.</p>}
    </section>
  );
}
