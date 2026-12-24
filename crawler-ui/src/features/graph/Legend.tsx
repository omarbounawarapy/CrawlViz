import { useState, type CSSProperties } from "react";

import { colorVar } from "../../shared/theme";
import { graphMessages as copy } from "./messages";
import styles from "./Legend.module.css";

const WIDE_SCREEN = "(min-width: 601px)";

const STAGES = [
  { fill: colorVar.stageCreated, stroke: colorVar.stageCreatedStroke },
  { fill: colorVar.stageFetched, stroke: colorVar.stageFetchedStroke },
  { fill: colorVar.stageFiltered, stroke: colorVar.stageFilteredStroke },
  { fill: colorVar.stageScored, stroke: colorVar.stageScoredStroke },
  { fill: colorVar.stageExpanded, stroke: colorVar.stageExpandedStroke },
] as const;
const RELEVANCES = [0.15, 0.5, 0.9] as const;

/** On a phone the key would cover the whole plate, so it starts folded there. */
const isWideScreen = () => typeof window.matchMedia !== "function" || window.matchMedia(WIDE_SCREEN).matches;

interface ScaleEndsProps {
  low: string;
  high: string;
  width: number;
}

/** The words under both ends of a drawn scale. */
function ScaleEnds({ low, high, width }: ScaleEndsProps) {
  return (
    <span className={styles.ends} style={{ "--scale-width": `${String(width)}px` } as CSSProperties}>
      <span>{low}</span>
      <span>{high}</span>
    </span>
  );
}

function StageScale() {
  const last = STAGES.length - 1;
  return (
    <svg width="148" height="22" aria-hidden="true">
      {STAGES.map(({ fill, stroke }, i) => (
        <circle
          key={fill}
          cx={8 + i * 29}
          cy="11"
          r={5 + i * 1.2}
          fill={fill}
          stroke={stroke}
          strokeWidth={i === last ? 2 : 1}
        />
      ))}
    </svg>
  );
}

function RelevanceScale() {
  return (
    <svg width="96" height="22" aria-hidden="true">
      {RELEVANCES.map((relevance, i) => (
        <g key={relevance}>
          <circle cx={12 + i * 34} cy="11" r="5" fill={colorVar.stageFiltered} />
          <circle
            cx={12 + i * 34}
            cy="11"
            r="8.5"
            fill="none"
            stroke={colorVar.vermilion}
            strokeWidth={0.75 + relevance * 3.25}
            strokeOpacity={0.35 + relevance * 0.65}
          />
        </g>
      ))}
    </svg>
  );
}

/**
 * The key, in plain words. Lightness is how far a page got, the vermilion ring how promising it
 * looked, and a square or diamond a link the crawler never turned into a page.
 */
export default function Legend() {
  const [open, setOpen] = useState(isWideScreen);
  return (
    <details
      className={styles.key}
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary className="disclosure">{copy.key}</summary>
      <div className={styles.groups}>
        <div className={styles.group}>
          <strong>{copy.howFar}</strong>
          <StageScale />
          <ScaleEnds low={copy.found} high={copy.expanded} width={148} />
        </div>
        <div className={styles.group}>
          <strong>{copy.howPromising}</strong>
          <RelevanceScale />
          <ScaleEnds low={copy.low} high={copy.high} width={96} />
        </div>
        <div className={styles.group}>
          <strong>{copy.neverFetched}</strong>
          <span className={styles.mark}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <rect x="1.5" y="1.5" width="9" height="9" className={styles.dropped} />
            </svg>
            {copy.droppedMark}
          </span>
          <span className={styles.mark}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 0.5 11.5 6 6 11.5 0.5 6Z" className={styles.trusted} />
            </svg>
            {copy.trustedMark}
          </span>
        </div>
      </div>
    </details>
  );
}
