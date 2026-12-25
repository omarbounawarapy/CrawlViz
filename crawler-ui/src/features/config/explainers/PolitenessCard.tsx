import type { FetchSettings } from "../crawlSettings";
import { politeness } from "./backoffModel";
import ExplainerFrame from "./ExplainerFrame";
import { fetchMessages as copy } from "./fetchMessages";
import styles from "./PolitenessCard.module.css";

const CRAWL_PAGES = 100;
const SECONDS_PER_MINUTE = 60;

export interface PolitenessCardProps {
  cfg: FetchSettings;
  workers: number;
  maxRetries: number;
  /** Assumed seconds per request. */
  latency: number;
}

/** The fetch settings as a few plain facts, so the effect of the values is visible without a chart. */
export default function PolitenessCard({ cfg, workers, maxRetries, latency }: PolitenessCardProps) {
  const { requestsPerSecond, inFlight, attempts, limitedBy } = politeness(cfg, { workers, maxRetries }, latency);
  const minutes = CRAWL_PAGES / requestsPerSecond / SECONDS_PER_MINUTE;
  const facts = [
    {
      fact: copy.rate(requestsPerSecond),
      why: limitedBy === "min_delay" ? copy.byDelay : copy.byWorkers(inFlight, latency),
    },
    {
      fact: requestsPerSecond > 0 ? copy.crawlTime(CRAWL_PAGES, minutes) : copy.noTimeBound(CRAWL_PAGES),
      why: copy.fetchOnly,
    },
    { fact: copy.inFlight(inFlight), why: copy.workersPlace },
    { fact: copy.attempts(attempts), why: copy.retriesPlace },
  ];
  return (
    <ExplainerFrame title={copy.politeness} summary={copy.usesDraft}>
      <ul className={styles.facts}>
        {facts.map(({ fact, why }) => (
          <li key={why}>
            <p className={styles.fact}>{fact}</p>
            <p className={styles.why}>{why}</p>
          </li>
        ))}
      </ul>
    </ExplainerFrame>
  );
}
