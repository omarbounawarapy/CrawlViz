import { formatCount, formatDuration } from "../../shared/lib";
import { Row, SectionTitle } from "../common";
import { crawlStatusWords, type CrawlFigures, type CrawlState } from "../crawl-session";
import { sessionMessages as copy } from "./messages";

const MS_PER_SECOND = 1000;

export interface SessionSummaryProps {
  state: CrawlState;
  metrics: CrawlFigures;
}

/** The crawl of this session in a few figures, and why it ended. */
export function SessionSummary({ state, metrics }: SessionSummaryProps) {
  if (state.nodes.size === 0) return null;
  const { word, reason } = crawlStatusWords(state);
  return (
    <section aria-labelledby="run-session-title">
      <SectionTitle id="run-session-title">{state.status === "RUNNING" ? copy.liveTitle : copy.title}</SectionTitle>
      <Row label={copy.discovered}>{formatCount(state.nodes.size)}</Row>
      <Row label={copy.elapsed}>{formatDuration(metrics.elapsed_seconds * MS_PER_SECOND)}</Row>
      <Row label={copy.errors}>{formatCount(state.errors.length)}</Row>
      <Row label={copy.status}>{word}</Row>
      {reason && <Row label={copy.endedBecause}>{reason}</Row>}
      {state.stop_detail && <Row label={copy.detail}>{state.stop_detail}</Row>}
    </section>
  );
}
