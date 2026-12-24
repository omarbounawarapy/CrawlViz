import { useFocusableWhenScrolling } from "../features/common";
import type { CrawlFigures, CrawlState } from "../features/crawl-session";
import { OverviewPanel } from "../features/overview";
import { PipelineMonitor } from "../features/pipeline";
import { classNames } from "../shared/ui";
import styles from "./MeasuresDrawer.module.css";
import { appMessages } from "./messages";

export interface MeasuresDrawerProps {
  state: CrawlState;
  metrics: CrawlFigures;
}

/** The panel beside the graph: what the crawl is doing, then each pipeline stage. Focusable while it scrolls. */
export default function MeasuresDrawer({ state, metrics }: MeasuresDrawerProps) {
  const ref = useFocusableWhenScrolling<HTMLElement>();
  return (
    <aside ref={ref} aria-label={appMessages.status.measurements} className={classNames("focus-box", styles.drawer)}>
      <OverviewPanel state={state} metrics={metrics} />
      <div className={styles.stages}>
        <PipelineMonitor pipelineStats={state.pipelineStats} eventLog={state.eventLog} errors={state.errors} />
      </div>
    </aside>
  );
}
