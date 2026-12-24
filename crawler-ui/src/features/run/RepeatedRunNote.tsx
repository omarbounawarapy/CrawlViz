import { formatDateTime } from "../../shared/lib";
import { Button } from "../../shared/ui";
import { runName, type RunSummary } from "../runs";
import styles from "./RepeatedRunNote.module.css";

const MS_PER_SECOND = 1000;

export interface RepeatedRunNoteProps {
  run: RunSummary;
  /** The run's random seed, or null while it is not known. */
  seed: number | null;
  /** Go back to choosing a blueprint file. */
  onDrop: () => void;
}

/** Says which recorded run the page is about to start again. */
export function RepeatedRunNote({ run, seed, onDrop }: RepeatedRunNoteProps) {
  const started = formatDateTime(run.started_at * MS_PER_SECOND);
  const seedWords = seed === null ? "" : ` and random seed ${String(seed)}`;
  return (
    <div className={styles.note}>
      <p>
        Repeats {runName(run)}, started {started}, with its own blueprint{seedWords}. Its settings that differ from the
        saved ones are listed below. Change what you want before you start.
      </p>
      <Button onClick={onDrop}>Choose a blueprint instead</Button>
    </div>
  );
}
