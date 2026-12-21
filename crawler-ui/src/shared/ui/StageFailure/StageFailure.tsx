import { describeStageFailure, type StageFailure as StageFailureRecord } from "../../lib";
import styles from "./StageFailure.module.css";

export interface StageFailureProps {
  failure: StageFailureRecord;
}

/** A stage failure in plain words: what happened, what to do, and the masked detail. */
export function StageFailure({ failure }: StageFailureProps) {
  const { summary, advice } = describeStageFailure(failure);
  return (
    <div className={styles.failure}>
      <p className={styles.summary}>
        {failure.stage}: {summary}
      </p>
      <p className={styles.advice}>{advice}</p>
      {failure.error_message ? <p className={styles.detail}>Detail: {failure.error_message}</p> : null}
    </div>
  );
}
