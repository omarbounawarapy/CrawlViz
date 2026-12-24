import type { ErrorRecord, PipelineEventMsg } from "../../../../docs/crawl_messages";
import { formatCount, formatDuration } from "../../shared/lib";
import { classNames, StageFailure } from "../../shared/ui";
import { PIPELINE_STAGE_LABELS } from "../crawl-session";
import { activityTabMessages as copy } from "./panelMessages";
import styles from "./tabs.module.css";

export interface ActivityTabProps {
  history: readonly PipelineEventMsg[];
  errors: readonly ErrorRecord[];
}

/** What the pipeline did with the page, and what went wrong. */
export default function ActivityTab({ history, errors }: ActivityTabProps) {
  return (
    <>
      {errors.length > 0 && (
        <>
          <h3 className={classNames(styles.heading, styles.failed)}>{copy.errors(formatCount(errors.length))}</h3>
          {errors.map((error, index) => (
            <div key={index} className={styles.failure}>
              <StageFailure failure={error} />
            </div>
          ))}
        </>
      )}

      <h3 className={styles.heading}>{copy.history}</h3>
      {/* A page found before this session's log began, as after a reconnect, has no events in it. */}
      {history.length === 0 && <p className={styles.note}>{copy.noHistory}</p>}
      {history.map(({ stage, phase, detail, duration_ms: duration }, index) => (
        <div key={index} className={styles.step}>
          <span className={styles.stage}>{PIPELINE_STAGE_LABELS[stage]}</span>
          <span className={classNames(styles.outcome, phase === "failed" && styles.failed)}>
            {detail ? copy.phaseWith(phase, detail) : phase}
          </span>
          {duration !== null && <span>{formatDuration(duration)}</span>}
        </div>
      ))}
    </>
  );
}
