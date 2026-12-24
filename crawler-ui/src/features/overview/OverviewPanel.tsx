import { formatCount } from "../../shared/lib";
import { MeasureBar } from "../../shared/ui";
import { stateLabel } from "../../utils/formatters";
import type { CrawlFigures, CrawlState } from "../crawl-session";
import styles from "./OverviewPanel.module.css";
import { overviewMeasures, pagesReaching } from "./measures";
import { overviewMessages as copy } from "./messages";

export interface OverviewPanelProps {
  state: CrawlState;
  metrics: CrawlFigures;
}

/** How many pages got at least as far as each stage, in the colours the graph gives the stages. */
function Funnel({ metrics }: Pick<OverviewPanelProps, "metrics">) {
  const reached = pagesReaching(metrics);
  const found = Math.max(1, ...reached.map(({ pages }) => pages));
  return (
    <div className={styles.funnel}>
      <h3 className={styles.heading}>{copy.funnel}</h3>
      {reached.map(({ stage, pages }) => (
        <MeasureBar
          key={stage}
          tall
          label={stateLabel(stage)}
          value={formatCount(pages)}
          share={pages / found}
          colour={`var(--color-stage-${stage.toLowerCase()})`}
        />
      ))}
      <p className={styles.explanation}>{copy.funnelNote}</p>
    </div>
  );
}

/** What the crawl is doing now: its figures, and how far its pages got. */
export default function OverviewPanel({ state, metrics }: OverviewPanelProps) {
  return (
    <div>
      <div className={styles.header}>
        <h2 className={styles.title}>{copy.title}</h2>
        <p className={styles.question}>{copy.question}</p>
      </div>
      <div className={styles.body}>
        <dl className={styles.measures}>
          {overviewMeasures(state, metrics).map(({ label, value, note }) => (
            // A <div> may group one term with its values directly under <dl>.
            <div key={label} className={styles.measure}>
              <dt>{label}</dt>
              <dd className={styles.value}>{value}</dd>
              {note && <dd className={styles.note}>{note}</dd>}
            </div>
          ))}
        </dl>
        <Funnel metrics={metrics} />
      </div>
    </div>
  );
}
