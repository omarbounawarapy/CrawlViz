import { formatDuration } from "../../shared/lib";
import { classNames, Status } from "../../shared/ui";
import { useFocusableWhenScrolling } from "../common";
import shared from "./Benchmark.module.css";
import styles from "./JobPanel.module.css";
import { jobMessages as copy } from "./messages";
import type { BenchmarkJob } from "./replies";

const NO_JOB_STATE = "idle";
const FAILED_STATES = ["failed", "interrupted"];
const MS_PER_SECOND = 1000;

/** The state of the current or last job, in a word, and how long it took. */
export function JobState({ job }: { job: BenchmarkJob }) {
  if (job.state === NO_JOB_STATE) return null;
  return (
    <Status ok={!FAILED_STATES.includes(job.state)}>
      {job.elapsed == null ? job.state : copy.state(job.state, formatDuration(job.elapsed * MS_PER_SECOND))}
    </Status>
  );
}

// The output scrolls past a fixed height; it takes keyboard focus once it does, so arrow keys scroll it.
function JobLog({ lines }: { lines: string[] }) {
  const ref = useFocusableWhenScrolling<HTMLPreElement>();
  return (
    <pre ref={ref} role="log" aria-label={copy.output} className={classNames("focus-box", styles.log)}>
      {lines.join("\n")}
    </pre>
  );
}

/** What the current or last job was, what it wrote so far, and its output. */
export default function JobProgress({ job }: { job: BenchmarkJob }) {
  if (job.state === NO_JOB_STATE) return null;
  const facts = [
    job.command,
    copy.resultFiles(job.new_results?.length ?? 0, job.expected_results ?? null),
    copy.rateLimits(job.rate_limit_mentions ?? 0),
  ];
  return (
    <>
      <p className={classNames(shared.note, styles.facts)}>{facts.filter(Boolean).join(" · ")}</p>
      <JobLog lines={job.log} />
    </>
  );
}
