import { formatCount, formatDateTime, formatDuration, formatTokens, MISSING } from "../../shared/lib";
import { stopReasonWords } from "../../utils/formatters";
import { Button } from "../../shared/ui";
import { ConfirmButton, ScrollRegion } from "../common";
import type { RunSummary } from "./api";
import { runsMessages as copy } from "./messages";
import { runName } from "./runName";
import styles from "./RunsPage.module.css";

const MS_PER_SECOND = 1000;

export interface RunsTableProps {
  runs: RunSummary[];
  /** The run being loaded, so its button says so; null when none is. */
  openingId: string | null;
  onOpen: (run: RunSummary) => void;
  onDelete: (run: RunSummary) => void;
  onRerun: (run: RunSummary) => void;
  onEdit: (run: RunSummary) => void;
}

function endWords(run: RunSummary): string {
  if (run.problem) return copy.problems[run.problem];
  if (run.recording) return copy.recording;
  return run.end_reason === null ? copy.cutOff : (stopReasonWords(run.end_reason) as string);
}

function LlmUse({ run }: { run: RunSummary }) {
  if (run.llm_calls === null) return <>{MISSING}</>;
  return (
    <>
      {copy.calls(formatCount(run.llm_calls), run.llm_calls === 1)}
      <span className={styles.detail}>{formatTokens((run.input_tokens ?? 0) + (run.output_tokens ?? 0))}</span>
    </>
  );
}

function RunRow({
  run,
  openingId,
  onOpen,
  onDelete,
  onRerun,
  onEdit,
}: Omit<RunsTableProps, "runs"> & { run: RunSummary }) {
  // Two runs of one blueprint differ by when they started, so a button names both.
  const label = `${runName(run)}, ${formatDateTime(run.started_at * MS_PER_SECOND)}`;
  const mode = run.mode === null ? copy.modeUnknown : (copy.modes[run.mode] ?? run.mode);
  return (
    <tr>
      <th scope="row">
        {runName(run)}
        {run.topic && <span className={styles.detail}>{run.topic}</span>}
        <span className={styles.detail}>{mode}</span>
        {run.rerun_of && <span className={styles.detail}>{copy.repeats(run.rerun_of)}</span>}
      </th>
      <td>{formatDateTime(run.started_at * MS_PER_SECOND)}</td>
      <td className="num">
        {run.pages_fetched === null
          ? MISSING
          : copy.pagesOf(formatCount(run.pages_fetched), formatCount(run.pages_found))}
      </td>
      <td className="num">{formatCount(run.pages_expanded)}</td>
      <td className="num">
        <LlmUse run={run} />
      </td>
      <td>
        {endWords(run)}
        {run.duration_seconds !== null && (
          <span className={styles.detail}>{formatDuration(run.duration_seconds * MS_PER_SECOND)}</span>
        )}
      </td>
      <td>
        <div className={styles.actions}>
          {run.problem === null && (
            <Button
              aria-label={copy.openLabel(label)}
              disabled={openingId !== null}
              onClick={() => {
                onOpen(run);
              }}
            >
              {openingId === run.run_id ? copy.opening : copy.open}
            </Button>
          )}
          {run.problem === null && !run.recording && (
            <Button
              aria-label={copy.editLabel(label)}
              onClick={() => {
                onEdit(run);
              }}
            >
              {copy.edit}
            </Button>
          )}
          {run.problem === null && !run.recording && (
            <ConfirmButton
              label={copy.rerun}
              aria-label={copy.rerunLabel(label)}
              confirmLabel={copy.rerunConfirm}
              onConfirm={() => {
                onRerun(run);
              }}
            />
          )}
          {!run.recording && (
            <ConfirmButton
              label={copy.delete}
              aria-label={copy.deleteLabel(label)}
              confirmLabel={copy.deleteConfirm}
              onConfirm={() => {
                onDelete(run);
              }}
            />
          )}
        </div>
      </td>
    </tr>
  );
}

/** The recorded runs, one row each, with what can be done with them. */
export function RunsTable({ runs, ...rowProps }: RunsTableProps) {
  return (
    <ScrollRegion label={copy.caption}>
      <table className={styles.table}>
        <caption className="sr-only">{copy.caption}</caption>
        <thead>
          <tr>
            {Object.entries(copy.columns).map(([key, words]) => (
              <th key={key} scope="col">
                {words}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => (
            <RunRow key={run.run_id} run={run} {...rowProps} />
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
