import { useMemo } from "react";
import type { PipelineEventMsg, PipelineStage } from "../../../../docs/crawl_messages";
import { formatCount, formatDuration } from "../../shared/lib";
import { classNames, MeasureBar, StageFailure } from "../../shared/ui";
import { EmptyState, ScrollRegion } from "../common";
import {
  PIPELINE_STAGE_LABELS,
  PIPELINE_STAGES,
  type CrawlState,
  type LoggedEvent,
  type StageStat,
} from "../crawl-session";
import styles from "./PipelinePanel.module.css";
import { pipelineMessages as copy } from "./messages";

const TICKS_SHOWN = 40;
const ERRORS_SHOWN = 10;

export type PipelinePanelProps = Pick<CrawlState, "pipelineStats" | "eventLog" | "errors">;

const inFlight = (stat: StageStat) => Math.max(0, stat.started - stat.completed - stat.failed);

function phaseOf(stat: StageStat | undefined): keyof typeof copy.phases {
  if (!stat) return "idle";
  if (stat.failed > 0) return "failed";
  if (inFlight(stat) > 0) return "active";
  return stat.completed > 0 ? "completed" : "idle";
}

function timing({ avg_duration_ms: average, last_duration_ms: last }: StageStat): string {
  if (average === null) return copy.noTiming;
  return copy.average(formatDuration(average)) + (last === null ? "" : copy.last(formatDuration(last)));
}

function StageBox({ stage, stat }: { stage: PipelineStage; stat: StageStat | undefined }) {
  const phase = phaseOf(stat);
  const working = stat ? inFlight(stat) : 0;
  return (
    <li className={styles.stage} data-phase={phase}>
      <h3 className={styles.name}>{PIPELINE_STAGE_LABELS[stage]}</h3>
      {/* The phase in words: the border alone would not say it (WCAG 1.4.1). */}
      <p className={classNames(styles.phase, phase === "failed" && styles.failed)}>{copy.phases[phase]}</p>
      <p className={styles.count}>{formatCount(stat?.completed ?? 0)}</p>
      <p>
        {working > 0 && <span className={styles.active}>{copy.inFlight(formatCount(working))}</span>}
        {stat && stat.failed > 0 && <span className={styles.failed}>{copy.failed(formatCount(stat.failed))}</span>}
        {copy.queue(formatCount(stat?.queue_size ?? 0))}
      </p>
      <p>{stat ? timing(stat) : copy.noTiming}</p>
    </li>
  );
}

function Throughput({ pipelineStats }: Pick<PipelinePanelProps, "pipelineStats">) {
  const completed = PIPELINE_STAGES.map((stage) => ({ stage, count: pipelineStats[stage]?.completed ?? 0 }));
  const most = Math.max(1, ...completed.map(({ count }) => count));
  return (
    <div className={styles.card}>
      <h3 className={styles.heading}>{copy.completed}</h3>
      {completed.map(({ stage, count }) => (
        <MeasureBar key={stage} label={PIPELINE_STAGE_LABELS[stage]} value={formatCount(count)} share={count / most} />
      ))}
    </div>
  );
}

/** The newest pipeline events, newest first, each with its place in the log. */
function recentTicks(eventLog: readonly LoggedEvent[]): { index: number; tick: PipelineEventMsg }[] {
  const ticks = [];
  for (let index = eventLog.length - 1; index >= 0 && ticks.length < TICKS_SHOWN; index -= 1) {
    const event = eventLog[index];
    if (event?.type === "PIPELINE_EVENT") ticks.push({ index, tick: event });
  }
  return ticks;
}

function Activity({ eventLog }: Pick<PipelinePanelProps, "eventLog">) {
  const ticks = useMemo(() => recentTicks(eventLog), [eventLog]);
  return (
    <div className={styles.card}>
      <h3 className={styles.heading}>{copy.activity}</h3>
      {ticks.length === 0 ? (
        <EmptyState>{copy.noActivity}</EmptyState>
      ) : (
        <ScrollRegion label={copy.activity} className={styles.list}>
          <div>
            {ticks.map(({ index, tick }) => (
              <div key={index} className={styles.tick}>
                <span className={styles.source}>{PIPELINE_STAGE_LABELS[tick.stage]}</span>
                <span className={classNames(styles.outcome, tick.phase === "failed" && styles.failed)}>
                  {tick.phase}
                </span>
                <span className={styles.detail}>{tick.detail}</span>
                {tick.duration_ms !== null && <span>{formatDuration(tick.duration_ms)}</span>}
              </div>
            ))}
          </div>
        </ScrollRegion>
      )}
    </div>
  );
}

function Errors({ errors }: Pick<PipelinePanelProps, "errors">) {
  const recent = errors.slice(-ERRORS_SHOWN).reverse();
  return (
    <div className={styles.card}>
      <h3 className={classNames(styles.heading, recent.length > 0 && styles.failed)}>
        {copy.errorsTotal(formatCount(errors.length))}
      </h3>
      {recent.length === 0 ? (
        <EmptyState>{copy.noErrors}</EmptyState>
      ) : (
        <ScrollRegion label={copy.errors} className={styles.list}>
          <div>
            {recent.map((error, index) => (
              <div key={errors.length - index} className={styles.error}>
                <StageFailure failure={error} />
              </div>
            ))}
          </div>
        </ScrollRegion>
      )}
    </div>
  );
}

/** Each pipeline stage with its queue and its timing, then the newest events and errors. */
export default function PipelinePanel({ pipelineStats, eventLog, errors }: PipelinePanelProps) {
  return (
    <div>
      <div className={styles.header}>
        <h2 className={styles.title}>{copy.title}</h2>
        <p className={styles.question}>{copy.question}</p>
      </div>
      <div className={styles.body}>
        <div>
          <p className={styles.order}>{copy.order}</p>
          <ScrollRegion label={copy.stages}>
            <ol className={styles.stages}>
              {PIPELINE_STAGES.map((stage) => (
                <StageBox key={stage} stage={stage} stat={pipelineStats[stage]} />
              ))}
            </ol>
          </ScrollRegion>
        </div>
        <Throughput pipelineStats={pipelineStats} />
        <div className={styles.recent}>
          <Activity eventLog={eventLog} />
          <Errors errors={errors} />
        </div>
      </div>
    </div>
  );
}
