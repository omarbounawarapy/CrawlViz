import type { ReactNode } from "react";
import { formatClock, formatCost, formatCount, formatTokens } from "../../shared/lib";
import type { LlmFacts, SubsystemEntry, SubsystemName, Subsystems, SubsystemState } from "../crawl-session";
import { healthMessages as copy, noticeFor } from "./messages";
import styles from "./HealthStrip.module.css";

const ORDER: readonly SubsystemName[] = ["embedder", "space", "llm", "fetch", "robots", "export"];
const MS_PER_SECOND = 1000;

export interface HealthStripProps {
  subsystems: Subsystems;
  /** Whether the crawl still runs. Afterwards only failures and the LLM use are of interest. */
  running: boolean;
  /** How the crawl on screen runs, in words; null when that is not known. */
  mode?: string | null;
  /** What can be done about the crawl from here, such as changing its settings. */
  action?: ReactNode;
}

/** Each state has a shape of its own, so it does not depend on colour. */
function StateMark({ state }: { state: SubsystemState }) {
  return (
    <svg className={styles.mark} data-state={state} viewBox="0 0 10 10" aria-hidden="true">
      {state === "ready" && <circle cx="5" cy="5" r="4" />}
      {state === "starting" && <path d="M5 1a4 4 0 0 1 0 8z" />}
      {state === "waiting" && <path d="M2 1h2v8H2zM6 1h2v8H6z" />}
      {state === "failed" && <path className={styles.stroke} d="M1.5 1.5 8.5 8.5M8.5 1.5 1.5 8.5" />}
      {state === "off" && <circle className={styles.stroke} cx="5" cy="5" r="3.5" />}
    </svg>
  );
}

function PartNotice({ entry }: { entry: SubsystemEntry }) {
  const { happened, next } = noticeFor(entry.subsystem, entry.reason);
  const retry = entry.retry_at === null ? "" : ` ${copy.triesAgain(formatClock(entry.retry_at * MS_PER_SECOND))}`;
  return (
    <li className={entry.state === "failed" ? styles.failure : undefined}>
      <strong>{happened}</strong> {next}
      {retry}
    </li>
  );
}

function Notices({ entries }: { entries: SubsystemEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <ul className={styles.notices}>
      {entries.map((entry) => (
        <PartNotice key={entry.subsystem} entry={entry} />
      ))}
    </ul>
  );
}

function LlmUse({ facts }: { facts: LlmFacts }) {
  const parts = [
    copy.calls(formatCount(facts.calls), facts.budget_calls === null ? null : formatCount(facts.budget_calls)),
    formatTokens(facts.input_tokens + facts.output_tokens, facts.budget_tokens),
  ];
  if (facts.cache_hits > 0) parts.push(copy.fromCache(formatCount(facts.cache_hits)));
  const notRecorded = facts.outcomes?.not_recorded ?? 0;
  if (notRecorded > 0) parts.push(copy.notRecorded(formatCount(notRecorded)));
  if (facts.calls_refused > 0) parts.push(copy.refused(formatCount(facts.calls_refused)));
  if (facts.estimated_cost_usd !== null) parts.push(formatCost(facts.estimated_cost_usd, facts.budget_cost_usd));
  return (
    <p className={styles.usage}>
      <span className="sr-only">{copy.usage}: </span>
      {parts.join(" · ")}
    </p>
  );
}

/** Without a count: it would be announced again for each call. */
function UnsavedCalls() {
  return (
    <ul className={styles.notices}>
      <li className={styles.failure}>
        <strong>{copy.notSaved.happened}</strong> {copy.notSaved.next}
      </li>
    </ul>
  );
}

/** What each part of the crawl is doing, what it waits for, and what the LLM has cost so far. */
export function HealthStrip({ subsystems, running, mode = null, action = null }: HealthStripProps) {
  const reported = ORDER.flatMap((name) => subsystems[name] ?? []).filter((entry) => entry.state !== "off");
  const shown = running ? reported : reported.filter((entry) => entry.state === "failed");
  const llm = subsystems.llm;
  const used = llm && llm.state !== "off" ? (llm.facts as unknown as LlmFacts) : null;
  if (shown.length === 0 && !used && mode === null && action === null) return null;
  return (
    <section className={styles.strip} aria-label={copy.title}>
      <div className={styles.row}>
        {mode !== null && <p className={styles.mode}>{mode}</p>}
        <ul className={styles.parts}>
          {shown.map((entry) => (
            <li key={entry.subsystem} className={styles.part}>
              <StateMark state={entry.state} />
              <span>{copy.names[entry.subsystem]}</span>
              <span className={styles.state}>{copy.states[entry.state]}</span>
            </li>
          ))}
        </ul>
        {used && <LlmUse facts={used} />}
        {action}
      </div>
      {running && (
        <div className={styles.waits}>
          <Notices entries={shown.filter((entry) => entry.state === "starting" || entry.state === "waiting")} />
        </div>
      )}
      {/* Only failures are announced: a wait ends by itself, often within a second. */}
      <div role="status">
        <Notices entries={shown.filter((entry) => entry.state === "failed")} />
        {(used?.unsaved_records ?? 0) > 0 && <UnsavedCalls />}
      </div>
    </section>
  );
}
