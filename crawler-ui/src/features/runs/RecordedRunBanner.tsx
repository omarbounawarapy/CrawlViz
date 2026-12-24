import { formatDateTime } from "../../shared/lib";
import { Button } from "../../shared/ui";
import type { RunSummary } from "./api";
import { runsMessages as copy } from "./messages";
import { runName } from "./runName";
import styles from "./RunsPage.module.css";

const MS_PER_SECOND = 1000;

export interface RecordedRunBannerProps {
  run: RunSummary;
  onClose: () => void;
}

/** Says that the graph shows a recorded run, not the live crawl, and leads back. */
export function RecordedRunBanner({ run, onClose }: RecordedRunBannerProps) {
  return (
    <div role="status" className={styles.banner}>
      <span>{copy.viewing(runName(run), formatDateTime(run.started_at * MS_PER_SECOND))}</span>
      <Button onClick={onClose}>{copy.close}</Button>
    </div>
  );
}
