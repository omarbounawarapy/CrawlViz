import { useId } from "react";
import type { PipelineSettings } from "../crawlSettings";
import { stageName } from "../pipelineNames";
import ExplainerFrame, { Picture, PictureNote, PictureText } from "./ExplainerFrame";
import { pipelineMessages as copy } from "./pipelineMessages";
import styles from "./PipelineFlow.module.css";

const BOX_WIDTH = 112;
const BOX_HEIGHT = 80;
const COLUMN = BOX_WIDTH + 18;
const ROW = BOX_HEIGHT + 16;
const LINE_HEIGHT = 14;

/** Not a pipeline in the settings: its batch size is in the Export section. */
const EXPORT = "export";
const SIDE_CHANNEL = "debug_log";

const FETCH_PATH = ["fetch", "extract", "filter", "transform", EXPORT];
const SCORING_LANE = ["score", "prioritize", "storage"];
const ROWS = [
  { stages: FETCH_PATH, isJoined: true },
  { stages: SCORING_LANE, isJoined: true },
  { stages: ["retry", SIDE_CHANNEL], isJoined: false },
];
const WIDTH = FETCH_PATH.length * COLUMN;
const HEIGHT = ROWS.length * ROW;

export interface PipelineFlowProps {
  pipelines: Record<string, PipelineSettings>;
  /** Rows the export writes at a time. */
  batchSize: number;
  /** The items waiting in each queue while a crawl runs. */
  queues?: Partial<Record<string, { size: number }>> | null;
}

/** The lines under a stage's name: its settings, and what waits for it now. */
function stageLines(stage: string, { pipelines, batchSize, queues }: PipelineFlowProps): string[] {
  if (stage === EXPORT) return [copy.batch(batchSize)];
  const settings = pipelines[stage];
  if (!settings) return [];
  const { workers, max_queue_size: bound } = settings;
  const live = queues?.[stage];
  return [
    copy.workers(workers),
    bound ? copy.bounded(bound) : copy.unbounded,
    ...(live ? [copy.waiting(live.size)] : []),
  ];
}

function StageBox({ stage, name, lines }: { stage: string; name: string; lines: string[] }) {
  return (
    <>
      <rect
        width={BOX_WIDTH}
        height={BOX_HEIGHT}
        rx="6"
        data-side={stage === SIDE_CHANNEL || undefined}
        className={styles.stage}
      />
      <PictureText tone="strong" x={BOX_WIDTH / 2} y="18" textAnchor="middle">
        {name}
      </PictureText>
      {lines.map((line, index) => (
        <PictureText key={line} x={BOX_WIDTH / 2} y={36 + index * LINE_HEIGHT} textAnchor="middle">
          {line}
        </PictureText>
      ))}
    </>
  );
}

/**
 * The pipeline stages as a picture: each box shows its workers and the bound of its queue, which
 * are edited in the table below it.
 */
export default function PipelineFlow(props: PipelineFlowProps) {
  const arrowId = useId();
  const boxes = ROWS.flatMap(({ stages, isJoined }, row) =>
    stages.map((stage, column) => ({
      stage,
      name: stage === EXPORT ? copy.exportStage : stageName(stage),
      lines: stageLines(stage, props),
      x: column * COLUMN + 1,
      y: row * ROW + 1,
      hasNext: isJoined && column < stages.length - 1,
    })),
  );
  const summary = copy.stages(boxes.length, FETCH_PATH.length, SCORING_LANE.length);
  const spoken = boxes.map(({ name, lines }) => `${name}: ${lines.join(", ")}.`).join(" ");
  return (
    <ExplainerFrame title={copy.title}>
      <Picture label={copy.title} width={WIDTH} height={HEIGHT} role="img" aria-label={`${summary} ${spoken}`}>
        <defs>
          <marker id={arrowId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 0 L8 4 L0 8 z" className={styles.head} />
          </marker>
        </defs>
        {boxes.map(({ stage, name, lines, x, y, hasNext }) => (
          <g key={stage} transform={`translate(${String(x)} ${String(y)})`}>
            {hasNext ? (
              <line
                x1={BOX_WIDTH}
                x2={COLUMN}
                y1={BOX_HEIGHT / 2}
                y2={BOX_HEIGHT / 2}
                markerEnd={`url(#${arrowId})`}
                className={styles.arrow}
              />
            ) : null}
            <StageBox stage={stage} name={name} lines={lines} />
          </g>
        ))}
      </Picture>
      <PictureNote>{copy.path}</PictureNote>
      <PictureNote>{copy.speed}</PictureNote>
    </ExplainerFrame>
  );
}
