import { Hint } from "../features/common";
import { crawlStatusWords, type CrawlLifecycle, type CrawlState } from "../features/crawl-session";
import { formatCount } from "../shared/lib";
import { Button, ConfirmButton } from "../shared/ui";
import styles from "./CrawlStatusBar.module.css";
import { appMessages } from "./messages";

/** Where the crawl on screen comes from: the live feed as it stands, the sample or a recording. */
export type FeedStatus = CrawlState["connectionStatus"] | "SAMPLE" | "RECORDED";

export interface CrawlStatusBarProps {
  crawl: Pick<CrawlState, "status" | "stop_reason" | "stopped_by_user">;
  feed: FeedStatus;
  /** A short line of figures; null when there is nothing to count. */
  figures: string | null;
  errorCount: number;
  measuresOpen: boolean;
  /** Missing where the page has no measurements to show. */
  onToggleMeasures?: () => void;
  onShowErrors: () => void;
  /** Missing for a crawl that cannot be stopped from here. */
  onStop?: () => void;
}

/** State is carried by shape and word, not by colour alone. */
function StatusMark({ status }: { status: CrawlLifecycle }) {
  return (
    <svg
      viewBox="0 0 10 10"
      aria-hidden="true"
      data-status={status}
      className={status === "RUNNING" ? `${styles.mark ?? ""} breathe` : styles.mark}
    >
      {status === "RUNNING" && <circle cx="5" cy="5" r="4" />}
      {status === "STOPPED" && <rect x="1" y="1" width="8" height="8" />}
      {status === "FAILED" && <path d="M1.5 1.5 8.5 8.5M8.5 1.5 1.5 8.5" />}
      {status === "IDLE" && <circle cx="5" cy="5" r="3.5" />}
    </svg>
  );
}

function CrawlWords({ crawl, feed }: Pick<CrawlStatusBarProps, "crawl" | "feed">) {
  const { word, reason } = crawlStatusWords(crawl);
  return (
    <span className={styles.status}>
      <StatusMark status={crawl.status} />
      {feed === "SAMPLE" ? appMessages.status.sample : word}
      {reason && <span className={styles.reason}>· {reason}</span>}
    </span>
  );
}

/** The right end of the top rule: what the crawl and the live feed are doing, and the actions on them. */
export default function CrawlStatusBar(props: CrawlStatusBarProps) {
  const { crawl, feed, figures, errorCount, measuresOpen, onToggleMeasures, onShowErrors, onStop } = props;
  const copy = appMessages.status;
  const [feedWords, feedHint] = appMessages.feed[feed];
  return (
    <div className={styles.bar}>
      {figures && <span className={styles.figures}>{figures}</span>}
      <CrawlWords crawl={crawl} feed={feed} />
      <span className={styles.feed}>
        <Hint text={feedHint}>{feedWords}</Hint>
      </span>
      {errorCount > 0 && (
        <Button variant="quiet" className={styles.errors} onClick={onShowErrors}>
          {copy.errors(formatCount(errorCount), errorCount === 1)}
        </Button>
      )}
      {crawl.status === "RUNNING" && onStop && (
        <ConfirmButton label={copy.stop} confirmLabel={copy.confirmStop} onConfirm={onStop} />
      )}
      {onToggleMeasures && (
        <Button pressed={measuresOpen} onClick={onToggleMeasures}>
          {copy.measurements}
        </Button>
      )}
    </div>
  );
}
