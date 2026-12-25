import { formatRounded } from "../../../shared/lib";
import styles from "./CascadeFunnel.module.css";
import { cascadeMessages as copy } from "./cascadeMessages";
import type { CascadeCounts } from "./cascadeModel";
import { Picture, PictureText } from "./ExplainerFrame";

const WIDTH = 600;
const BARS_HEIGHT = 90;
const HEIGHT = BARS_HEIGHT + 64;
const BINS = 20;

const x = (score: number) => Math.max(0, Math.min(1, score)) * WIDTH;

export interface ScoreHistogramProps {
  scores: number[];
  counts: CascadeCounts;
}

/** How many of the example page's links have each score, with the two cut-offs. */
export function ScoreHistogram({ scores, counts }: ScoreHistogramProps) {
  const { lowCut, highCut, usedPercentiles } = counts;
  const bins = Array.from({ length: BINS }, (_, bin) => ({
    start: bin / BINS,
    middle: (bin + 0.5) / BINS,
    count: scores.filter((score) => Math.min(BINS - 1, Math.floor(score * BINS)) === bin).length,
  })).filter(({ count }) => count > 0);
  const peak = Math.max(...bins.map(({ count }) => count), 1);
  const zoneOf = (score: number) => {
    if (score < lowCut) return "low";
    return score > highCut ? "high" : "mid";
  };
  const cuts = [
    { end: "low", at: x(lowCut), label: formatRounded(lowCut, 2) },
    { end: "high", at: x(highCut), label: formatRounded(highCut, 2) },
  ];
  return (
    <Picture
      label={copy.axis}
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label={copy.histogram(scores.length, formatRounded(lowCut, 2), formatRounded(highCut, 2))}
    >
      {bins.map(({ start, middle, count }) => {
        const height = (count / peak) * BARS_HEIGHT;
        return (
          <rect
            key={start}
            x={x(start) + 1}
            y={BARS_HEIGHT - height}
            width={WIDTH / BINS - 2}
            height={height}
            data-zone={zoneOf(middle)}
            className={styles.bar}
          />
        );
      })}
      {cuts.map(({ end, at, label }) => (
        <g key={end}>
          <line x1={at} x2={at} y1="0" y2={BARS_HEIGHT + 6} className={styles.cut} />
          <PictureText tone="strong" x={at} y={BARS_HEIGHT + 20} textAnchor="middle">
            {label}
          </PictureText>
        </g>
      ))}
      <PictureText tone="quiet" x="0" y={BARS_HEIGHT + 40}>
        {copy.weakest}
      </PictureText>
      <PictureText x={WIDTH / 2} y={BARS_HEIGHT + 40} textAnchor="middle">
        {copy.axis}
      </PictureText>
      <PictureText tone="quiet" x={WIDTH} y={BARS_HEIGHT + 40} textAnchor="end">
        {copy.strongest}
      </PictureText>
      {usedPercentiles ? (
        <PictureText tone="quiet" x={WIDTH / 2} y={BARS_HEIGHT + 56} textAnchor="middle">
          {copy.movedCuts}
        </PictureText>
      ) : null}
    </Picture>
  );
}
