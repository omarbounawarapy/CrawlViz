import { useEffect, useMemo, useState } from "react";
import { formatCount } from "../../shared/lib";
import { armLine } from "./armLines";
import { armName, armsIn } from "./arms";
import styles from "./HarvestChart.module.css";
import {
  bandPath,
  harvestScales,
  lastSharedK,
  lineEnds,
  linePath,
  measuredPoints,
  PLOT,
  rankingAt,
  type HarvestScales,
} from "./harvestPlot";
import { figure } from "./labels";
import { resultsMessages as copy } from "./messages";
import type { ArmCurves } from "./replies";

const SHARE_TICKS = [0, 0.25, 0.5, 0.75, 1];
const PAGE_TICKS = [1, 10, 30, 50, 100];
const SHARE_DIGITS = 2;
/** The arm whose interval is drawn: the one under study. */
const BANDED_ARM = "cascade";

const READOUT = { width: 215, gap: 8, title: 14, firstRow: 29, rowStep: 15, padding: 20 } as const;

function Axes({ scales }: { scales: HarvestScales }) {
  const middleX = (PLOT.left + PLOT.right) / 2;
  const middleY = (PLOT.top + PLOT.bottom) / 2;
  return (
    <g className={styles.axes}>
      {SHARE_TICKS.map((share) => (
        <g key={share}>
          <line x1={PLOT.left} x2={PLOT.right} y1={scales.y(share)} y2={scales.y(share)} />
          <text x={PLOT.left - 6} y={scales.y(share) + 4} textAnchor="end">
            {figure(share, SHARE_DIGITS)}
          </text>
        </g>
      ))}
      {PAGE_TICKS.filter((k) => k <= scales.maxK).map((k) => (
        <text key={k} x={scales.x(k)} y={PLOT.bottom + 18} textAnchor="middle">
          {formatCount(k)}
        </text>
      ))}
      <text x={middleX} y={PLOT.height - 5} textAnchor="middle">
        {copy.pagesFetched}
      </text>
      <text transform={`translate(12 ${String(middleY)}) rotate(-90)`} textAnchor="middle">
        {copy.shareRelevant}
      </text>
    </g>
  );
}

function Curves({ series, scales }: { series: ArmCurves; scales: HarvestScales }) {
  return (
    <>
      <path className={styles.band} d={bandPath(measuredPoints(series[BANDED_ARM]), scales)} />
      {armsIn(series).map((arm) => {
        const { stroke, width, dash } = armLine(arm);
        const path = linePath(measuredPoints(series[arm]), scales);
        return <path key={arm} fill="none" stroke={stroke} strokeWidth={width} strokeDasharray={dash} d={path} />;
      })}
      {lineEnds(series, scales).map(({ arm, x, y }) => (
        <text key={arm} className={styles.name} x={x + 6} y={y}>
          {copy.armRuns(armName(arm), series[arm]?.runs ?? 0)}
        </text>
      ))}
    </>
  );
}

/** The values at the k under the pointer, on the side of it that has room. */
function Readout({ k, series, scales }: { k: number; series: ArmCurves; scales: HarvestScales }) {
  const ranking = rankingAt(series, k);
  const x = scales.x(k);
  const boxX = x > PLOT.width / 2 ? x - READOUT.width - READOUT.gap : x + READOUT.gap;
  const textX = boxX + READOUT.gap;
  return (
    <g className={styles.readout}>
      <line x1={x} x2={x} y1={PLOT.top} y2={PLOT.bottom} />
      <rect x={boxX} y={PLOT.top} width={READOUT.width} height={READOUT.padding + ranking.length * READOUT.rowStep} />
      <text className={styles.at} x={textX} y={PLOT.top + READOUT.title}>
        {copy.atK(k)}
      </text>
      {ranking.map(({ arm, mean }, row) => (
        <text key={arm} x={textX} y={PLOT.top + READOUT.firstRow + row * READOUT.rowStep}>
          {copy.armFigure(armName(arm), figure(mean, SHARE_DIGITS))}
        </text>
      ))}
    </g>
  );
}

/** The share of relevant pages against pages fetched, one line per arm. */
export default function HarvestChart({ series }: { series: ArmCurves }) {
  const scales = useMemo(() => harvestScales(series), [series]);
  const [pointedK, setPointedK] = useState<number | null>(null);
  // The readout can be dismissed without moving the pointer (WCAG 1.4.13).
  useEffect(() => {
    if (pointedK === null) return undefined;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPointedK(null);
    };
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("keydown", dismiss);
    };
  }, [pointedK]);

  // The picture's text alternative: the ranking at the last k every arm reached.
  const comparedAt = lastSharedK(series);
  const ranking = rankingAt(series, comparedAt)
    .map(({ arm, mean }) => copy.armRanked(armName(arm), figure(mean, SHARE_DIGITS)))
    .join(", ");
  return (
    <svg
      viewBox={`0 0 ${String(PLOT.width)} ${String(PLOT.height)}`}
      role="img"
      className={styles.chart}
      aria-label={copy.chart(comparedAt, ranking)}
      onMouseLeave={() => {
        setPointedK(null);
      }}
      onMouseMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        setPointedK(scales.kAt(((event.clientX - box.left) / box.width) * PLOT.width));
      }}
    >
      <Axes scales={scales} />
      <Curves series={series} scales={scales} />
      {pointedK !== null && <Readout k={pointedK} series={series} scales={scales} />}
    </svg>
  );
}
