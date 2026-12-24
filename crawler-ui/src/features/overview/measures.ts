/** The figures of the overview, computed from the crawl state. */
import { formatCost, formatCount, formatDecimal, formatDuration, formatPercent, formatTokens } from "../../shared/lib";
import {
  crawlStatusWords,
  NODE_STATE_ORDER,
  PIPELINE_STAGE_LABELS,
  PIPELINE_STAGES,
  type CrawlFigures,
  type CrawlState,
  type LlmFacts,
} from "../crawl-session";
import { overviewMessages as copy } from "./messages";

export interface Measure {
  label: string;
  value: string;
  /** What the figure is made of, or what it is compared with. */
  note: string | null;
}

const MS_PER_SECOND = 1000;
const RATE_DIGITS = 2;

const measure = (label: string, value: string, note: string | null = null): Measure => ({ label, value, note });

/** What the crawl has asked of its LLM so far; nothing before the LLM is in use. */
function llmMeasures({ subsystems: { llm } }: CrawlState): Measure[] {
  if (!llm || llm.state === "off") return [];
  const facts = llm.facts as LlmFacts;
  const cap = facts.budget_calls === null ? copy.noCap : copy.cap(formatCount(facts.budget_calls));
  const refused = facts.calls_refused > 0 ? copy.refused(formatCount(facts.calls_refused)) : "";
  const tokens = formatTokens(facts.input_tokens + facts.output_tokens, facts.budget_tokens);
  const cost = facts.estimated_cost_usd;
  return [
    measure(copy.calls, formatCount(facts.calls), cap + refused),
    measure(copy.tokens, tokens, copy.tokensInOut(formatTokens(facts.input_tokens), formatTokens(facts.output_tokens))),
    measure(copy.cached, formatCount(facts.cache_hits)),
    ...(cost === null ? [] : [measure(copy.cost, formatCost(cost, facts.budget_cost_usd))]),
  ];
}

function slowestStage({ pipelineStats }: CrawlState): Measure {
  const timed = PIPELINE_STAGES.flatMap((stage) => {
    const average = pipelineStats[stage]?.avg_duration_ms ?? null;
    return average === null ? [] : [{ stage, average }];
  });
  const [slowest] = timed.sort((a, b) => b.average - a.average);
  if (!slowest) return measure(copy.slowest, copy.slowestUnknown);
  return measure(copy.slowest, PIPELINE_STAGE_LABELS[slowest.stage], copy.average(formatDuration(slowest.average)));
}

export function overviewMeasures(state: CrawlState, figures: CrawlFigures): Measure[] {
  const { elapsed_seconds: elapsed, candidatesDropped: dropped, candidatesTrusted: trusted } = figures;
  const rate = elapsed > 0 ? figures.nodes_fetched / elapsed : 0;
  const evaluated = dropped + trusted;
  const droppedShare = evaluated > 0 ? dropped / evaluated : 0;
  const { word, reason } = crawlStatusWords(state);
  return [
    measure(copy.pages, formatCount(state.nodes.size), copy.linksFollowed(formatCount(state.edges.size))),
    measure(copy.throughput, copy.pagesPerSecond(formatDecimal(rate, RATE_DIGITS))),
    measure(copy.elapsed, formatDuration(elapsed * MS_PER_SECOND), copy.status(word, reason)),
    measure(copy.skipped, formatCount(dropped), copy.skippedOf(formatCount(evaluated), formatPercent(droppedShare))),
    ...llmMeasures(state),
    measure(copy.errors, formatCount(state.errors.length), copy.errorsWhere),
    slowestStage(state),
  ];
}

/**
 * How many pages reached at least each stage. A page counts at every stage it passed: counting only
 * where pages stand now would make the later stages look too small.
 */
export function pagesReaching({ stateCounts }: Pick<CrawlFigures, "stateCounts">) {
  return NODE_STATE_ORDER.map((stage, index) => ({
    stage,
    pages: NODE_STATE_ORDER.slice(index).reduce((sum, later) => sum + stateCounts[later], 0),
  }));
}
