import { formatDateTime } from "../../shared/lib";
import { Button } from "../../shared/ui";
import { runName, type RunSummary } from "../runs";
import { repeatMessages as copy } from "./messages";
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
  return (
    <div className={styles.note}>
      <p>{copy.note(runName(run), started, seed)}</p>
      <Button onClick={onDrop}>{copy.drop}</Button>
    </div>
  );
}
