import { useId, useState } from "react";
import { NumberField } from "../../../shared/ui";
import type { FetchSettings } from "../crawlSettings";
import BackoffChart from "./BackoffChart";
import { DEFAULT_LATENCY } from "./backoffModel";
import styles from "./FetchExplainers.module.css";
import { fetchMessages as copy } from "./fetchMessages";
import PolitenessCard from "./PolitenessCard";

export interface FetchExplainersProps {
  cfg: FetchSettings;
  workers: number;
  maxRetries: number;
  onChange: (path: string, value: unknown) => void;
}

/**
 * Pictures of the Fetch section. The one assumption they share, how long a request takes, is an
 * input here: it is not saved, and it is named on the page.
 */
export default function FetchExplainers({ cfg, workers, maxRetries, onChange }: FetchExplainersProps) {
  const [latency, setLatency] = useState(DEFAULT_LATENCY);
  const latencyId = useId();
  return (
    <>
      <div className={styles.latency}>
        <label htmlFor={latencyId}>{copy.latency}</label>
        <NumberField
          id={latencyId}
          value={latency}
          unit="s"
          onChange={(seconds) => {
            setLatency(Math.max(seconds ?? DEFAULT_LATENCY, 0));
          }}
        />
      </div>
      <PolitenessCard cfg={cfg} workers={workers} maxRetries={maxRetries} latency={latency} />
      <BackoffChart
        cfg={cfg}
        latency={latency}
        onMinDelay={(seconds) => {
          onChange("fetch.min_delay", seconds);
        }}
      />
    </>
  );
}
