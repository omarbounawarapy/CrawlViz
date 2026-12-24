import { useMemo, useState } from "react";
import { formatCount, formatDuration, formatScore, formatTokens, MISSING } from "../../shared/lib";
import { Button } from "../../shared/ui";
import { pathOf } from "../../utils/formatters";
import { crawlStatusWords, type LlmFacts, type Subsystems } from "../crawl-session";
import { bestPages, type SummaryPage } from "./bestPages";
import { summaryMessages as copy } from "./messages";
import styles from "./RunSummaryCard.module.css";

const PAGES_SHOWN = 5;
const MS_PER_SECOND = 1000;
const ROOMY_SCREEN = "(min-width: 601px)";

export interface RunSummaryCardProps {
  state: {
    status: string;
    stop_reason: string | null;
    stopped_by_user: boolean;
    duration_seconds: number | null;
    nodes: ReadonlyMap<string, SummaryPage>;
    nodeDetails: Readonly<Record<string, { priority?: number | null }>>;
    subsystems: Subsystems;
  };
  metrics: { nodes_fetched: number; stateCounts: { EXPANDED: number } };
  onSelectPage: (page: SummaryPage) => void;
}

const callWords = ({ calls, cache_hits: cached }: LlmFacts) =>
  cached > 0 ? copy.callsAndCached(formatCount(calls), formatCount(cached)) : formatCount(calls);

function figuresOf({ state, metrics }: Pick<RunSummaryCardProps, "state" | "metrics">): [string, string][] {
  const llm = state.subsystems.llm;
  const used = llm && llm.state !== "off" ? (llm.facts as unknown as LlmFacts) : null;
  const seconds = state.duration_seconds;
  return [
    [copy.figures.fetched, copy.ofFound(formatCount(metrics.nodes_fetched), formatCount(state.nodes.size))],
    [copy.figures.followed, formatCount(metrics.stateCounts.EXPANDED)],
    [copy.figures.calls, used ? callWords(used) : MISSING],
    [copy.figures.tokens, used ? formatTokens(used.input_tokens + used.output_tokens) : MISSING],
    [copy.figures.duration, seconds === null ? MISSING : formatDuration(seconds * MS_PER_SECOND)],
  ];
}

// On a phone the open card would leave no room for the graph, so it starts folded, like the legend.
const startsOpen = () => (typeof window.matchMedia === "function" ? window.matchMedia(ROOMY_SCREEN).matches : true);

/** Why a crawl ran out of links on its start page; null when it got further or was stopped by a limit. */
function deadEnd({ state, metrics }: Pick<RunSummaryCardProps, "state" | "metrics">): string | null {
  if (state.stop_reason !== "FRONTIER_EXHAUSTED") return null;
  if (metrics.nodes_fetched === 0) return copy.startPageFailed;
  return [...state.nodes.values()].some((page) => page.parent_id != null) ? null : copy.noLinksOnStartPage;
}

/** What a crawl that has ended achieved: its figures, why it ended and its best pages. */
export function RunSummaryCard({ state, metrics, onSelectPage }: RunSummaryCardProps) {
  const best = useMemo(() => bestPages(state.nodes, state.nodeDetails, PAGES_SHOWN), [state.nodes, state.nodeDetails]);
  const [open] = useState(startsOpen);
  const { word, reason } = crawlStatusWords(state);
  const stuck = deadEnd({ state, metrics });
  return (
    <details className={styles.card} open={open}>
      <summary className={styles.heading}>
        <h2 className={styles.title}>{copy.title}</h2>
        <span>{reason ? `${word}: ${reason}` : word}</span>
      </summary>
      <div className={styles.body}>
        <dl className={styles.figures}>
          {figuresOf({ state, metrics }).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {best.length === 0 ? (
          <p className={styles.note}>{stuck ?? copy.noScores}</p>
        ) : (
          <section className={styles.best}>
            <h3 className={styles.title}>{copy.best(best.length)}</h3>
            <p className={styles.note}>{copy.bestNote}</p>
            <ol className={styles.pages}>
              {best.map(({ page, priority }) => (
                <li key={page.node_id}>
                  <Button
                    variant="quiet"
                    title={page.url}
                    onClick={() => {
                      onSelectPage(page);
                    }}
                  >
                    {pathOf(page.url) || page.url}
                  </Button>{" "}
                  <span className={styles.note}>{copy.priority(formatScore("priority", priority))}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </details>
  );
}
