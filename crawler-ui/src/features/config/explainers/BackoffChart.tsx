import { useMemo, useState } from "react";
import { Chip } from "../../../shared/ui";
import type { FetchSettings } from "../crawlSettings";
import { DEFAULT_LATENCY, scenario, summary, timeline } from "./backoffModel";
import { ChartPanel } from "./ChartPanel";
import { CHART_LEFT, CHART_RIGHT, CHART_WIDTH, niceMax, PANEL_HEIGHT, PANEL_TOP, roundUp } from "./chartScale";
import { DelayHandle, MAX_DELAY } from "./DelayHandle";
import ExplainerFrame, { Picture, PictureNote, PictureText } from "./ExplainerFrame";
import { fetchMessages as copy } from "./fetchMessages";

const REQUESTS = 60;
const BURST = 8;
const PANEL_STRIDE = PANEL_TOP + PANEL_HEIGHT + 50;
const HEIGHT = 2 * PANEL_STRIDE;

export type BackoffChartSettings = Omit<FetchSettings, "respect_robots">;

export interface BackoffChartProps {
  cfg: BackoffChartSettings;
  /** Assumed seconds per request. */
  latency?: number;
  /** Changes the minimum delay in the draft; without it the chart is a picture only. */
  onMinDelay?: (seconds: number) => void;
}

/** Example requests with an optional burst of rate-limit (429) replies, as two charts on one time axis. */
export default function BackoffChart({ cfg, latency = DEFAULT_LATENCY, onMinDelay }: BackoffChartProps) {
  const [hasBurst, setHasBurst] = useState(true);
  const requests = useMemo(
    () => timeline(scenario(REQUESTS, hasBurst ? BURST : 0), cfg, latency),
    [cfg, hasBurst, latency],
  );
  const { steadyRate, worstWait } = summary(cfg, latency);
  const end = Math.max(requests.at(-1)?.t ?? 0, 1);
  // This axis comes from the settings, not from the points, so it stays while the handle is dragged.
  const longestWait = roundUp(Math.max(cfg.min_delay, MAX_DELAY) + cfg.backoff_max + cfg.jitter_max);
  const highestRate = niceMax(Math.max(...requests.map(({ rate }) => rate)));
  const peakWait = Math.max(...requests.map(({ wait }) => wait));
  return (
    <ExplainerFrame title={copy.pace} summary={copy.paceSummary(steadyRate, worstWait)}>
      <div>
        <Chip
          pressed={hasBurst}
          onClick={() => {
            setHasBurst(!hasBurst);
          }}
        >
          {copy.burst(BURST)}
        </Chip>
      </div>
      <Picture
        label={copy.pace}
        width={CHART_WIDTH}
        height={HEIGHT}
        role="group"
        aria-label={copy.chart(REQUESTS, end, peakWait)}
      >
        <ChartPanel label={copy.wait} top={0} requests={requests} measure="wait" max={longestWait} end={end}>
          {onMinDelay ? <DelayHandle value={cfg.min_delay} max={longestWait} onChange={onMinDelay} /> : null}
        </ChartPanel>
        <ChartPanel
          label={copy.perSecond}
          top={PANEL_STRIDE}
          requests={requests}
          measure="rate"
          max={highestRate}
          end={end}
        />
        <PictureText aria-hidden="true" x={(CHART_LEFT + CHART_RIGHT) / 2} y={HEIGHT - 4} textAnchor="middle">
          {copy.time}
        </PictureText>
      </Picture>
      <PictureNote>
        {copy.reading(latency, cfg.jitter_max / 2)}
        {onMinDelay ? copy.drag : null}
      </PictureNote>
    </ExplainerFrame>
  );
}
