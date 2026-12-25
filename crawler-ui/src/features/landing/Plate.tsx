import { useMemo } from "react";
import { formatScore } from "../../shared/lib";
import { colorVar } from "../../shared/theme";
import { landingMessages } from "./messages";
import styles from "./Plate.module.css";
import { growPlate, placeNote, type PlateGraph, type PlateNote, type PlatePage } from "./plateGraph";

const { plate: copy } = landingMessages;

const FULL = { width: 640, height: 520, reach: 130 };
const COMPACT = { width: 320, height: 260, reach: 62 };

/** The marks by depth: the closer to the seed, the further along a page is, and the darker. */
const FILLS = [colorVar.ink, colorVar.stageScored, colorVar.stageFiltered, colorVar.stageFetched];
const EDGES = [colorVar.ink, colorVar.ink2, colorVar.stageScored, colorVar.stageFiltered];

/** Links judged at least this relevant wear a ring. */
const RING_FROM = 0.55;

const LINE_HEIGHT = 16;

/** The drawing grows from the seed outwards. */
const appearing = (depth: number, order: number) => ({
  animationDelay: `${String(0.05 + depth * 0.12 + order * 0.004)}s`,
});

function radiusOf({ depth }: PlatePage, isCompact: boolean): number {
  const radius = depth === 0 ? 11 : 10 - depth * 1.6;
  return isCompact ? radius * 0.55 + 1 : radius;
}

interface PageMarkProps {
  page: PlatePage;
  radius: number;
  /** Shows what the crawler judged: rings, dropped links and trusted ones. */
  isJudged: boolean;
}

function PageMark({ page, radius, isJudged }: PageMarkProps) {
  const { id, x, y, depth, score, kind } = page;
  const square = { x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 };
  if (isJudged && kind === "dropped") {
    return <rect {...square} className={styles.dropped} style={appearing(depth, id)} />;
  }
  const look = { fill: FILLS[depth], stroke: EDGES[depth], strokeWidth: depth === 0 ? 2 : 1.5 };
  return (
    <g className={styles.page} style={appearing(depth, id)}>
      {isJudged && depth > 0 && score > RING_FROM ? (
        <circle
          className={styles.ring}
          cx={x}
          cy={y}
          r={radius + 3.5}
          strokeWidth={0.75 + score * 3}
          opacity={0.35 + score * 0.65}
        />
      ) : null}
      {isJudged && kind === "trusted" ? (
        <rect {...square} {...look} transform={`rotate(45 ${String(x)} ${String(y)})`} />
      ) : (
        <circle cx={x} cy={y} r={radius} {...look} />
      )}
    </g>
  );
}

/** The score of one page and the reason for it, on a leader line. */
function Note({ note: { page, side, x, y, width, height } }: { note: PlateNote }) {
  const isRight = side.x > 0;
  const textX = isRight ? x : x + width;
  return (
    <g className={styles.note} style={{ animationDelay: "0.6s" }}>
      <line
        className={styles.leader}
        x1={page.x + side.x * 9}
        y1={page.y + side.y * 9}
        x2={isRight ? x - 4 : x + width + 4}
        y2={side.y > 0 ? y + 8 : y + height - 4}
      />
      <rect className={styles.card} x={x - 10} y={y - 6} width={width + 20} height={height + 12} />
      <g textAnchor={isRight ? "start" : "end"}>
        <text className={styles.score} x={textX} y={y + LINE_HEIGHT}>
          {formatScore("nlp", page.score)}
        </text>
        {copy.reason.map((line, index) => (
          <text key={line} className={styles.words} x={textX} y={y + 36 + index * LINE_HEIGHT}>
            {line}
          </text>
        ))}
      </g>
    </g>
  );
}

const viewBoxOf = ({ box }: PlateGraph) => [box.x, box.y, box.width, box.height].join(" ");

export interface PlateProps {
  /** The number the drawing grows from. */
  seed: number;
  branches: number;
  isCompact?: boolean;
  /** False for a crawl that follows every link. */
  isSelective?: boolean;
  /** Without the entrance. */
  isStill?: boolean;
}

/** An illustrative crawl graph, not crawl data. */
export default function Plate({ seed, branches, isCompact = false, isSelective = true, isStill = false }: PlateProps) {
  const graph = useMemo(
    () => growPlate({ seed, branches, ...(isCompact ? COMPACT : FULL) }),
    [seed, branches, isCompact],
  );
  const note = isCompact ? null : placeNote(graph);
  return (
    <svg
      className={isStill ? `${styles.plate ?? ""} ${styles.still ?? ""}` : styles.plate}
      viewBox={viewBoxOf(graph)}
      role="img"
      aria-label={isSelective ? copy.selective : copy.everyLink}
    >
      {graph.links.map(({ from, to }) => (
        <line
          key={to.id}
          className={styles.link}
          x1={from.x}
          y1={from.y}
          x2={to.x}
          y2={to.y}
          style={appearing(to.depth, to.id)}
        />
      ))}
      {graph.pages.map((page) => (
        <PageMark key={page.id} page={page} radius={radiusOf(page, isCompact)} isJudged={isSelective} />
      ))}
      {note ? <Note note={note} /> : null}
    </svg>
  );
}
