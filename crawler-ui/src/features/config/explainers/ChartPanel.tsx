import type { ReactNode } from "react";
import { formatRounded, svgNumber } from "../../../shared/lib";
import styles from "./BackoffChart.module.css";
import type { TimedRequest } from "./backoffModel";
import { CHART_LEFT, CHART_RIGHT, PANEL_HEIGHT, PANEL_TOP, xOf, yOf } from "./chartScale";
import { PictureText } from "./ExplainerFrame";

const TIME_TICKS = [0, 0.25, 0.5, 0.75, 1];
const NARROWEST_BAND = 2;

export interface ChartPanelProps {
  label: string;
  top: number;
  requests: TimedRequest[];
  measure: "wait" | "rate";
  /** Where the panel's own axis ends, and where the time axis does. */
  max: number;
  end: number;
  /** A control on the chart; the drawing itself is described by the picture's label. */
  children?: ReactNode;
}

/** One measure of the example requests over time, with the 429 replies shaded. */
export function ChartPanel({ label, top, requests, measure, max, end, children }: ChartPanelProps) {
  const points = requests.map(
    (request) => `${svgNumber(xOf(request.t, end))} ${svgNumber(yOf(request[measure], max))}`,
  );
  const refused = requests.filter(({ outcome }) => outcome === "429").map(({ t }) => xOf(t, end));
  const [from = 0] = refused;
  const to = refused.at(-1) ?? from;
  return (
    <g transform={`translate(0 ${String(top)})`}>
      <g aria-hidden="true">
        <PictureText tone="strong" x={CHART_LEFT} y="10">
          {label}
        </PictureText>
        {refused.length > 0 ? (
          <rect
            x={from}
            y={PANEL_TOP}
            width={Math.max(to - from, NARROWEST_BAND)}
            height={PANEL_HEIGHT}
            className={styles.refused}
          />
        ) : null}
        {[0, max / 2, max].map((value) => (
          <g key={value} transform={`translate(0 ${String(yOf(value, max))})`}>
            <line x1={CHART_LEFT} x2={CHART_RIGHT} className={styles.rule} />
            <PictureText tone="quiet" x={CHART_LEFT - 8} y="4" textAnchor="end">
              {formatRounded(value, 2)}
            </PictureText>
          </g>
        ))}
        {TIME_TICKS.map((share) => (
          <PictureText key={share} tone="quiet" x={xOf(share, 1)} y={PANEL_TOP + PANEL_HEIGHT + 16} textAnchor="middle">
            {formatRounded(share * end, 0)}
          </PictureText>
        ))}
        <path d={`M${points.join("L")}`} className={styles.line} />
      </g>
      {children}
    </g>
  );
}
