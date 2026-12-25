/** The words of the Benchmark page. */
import { formatCount } from "../../shared/lib";
import { GRADE_NAMES } from "./labels";

export const pageMessages = {
  title: "Benchmark",
  lead:
    "Does the cascade find more relevant pages per fetch than the baselines, and at what token cost? " +
    "Results, runs, the labelled graph and the human audit of the judge.",
  sections: "Benchmark sections",
  overview: "Overview",
  results: "Results",
  runs: "Runs",
  graph: "Graph",
  audit: "Audit",
  loading: "Loading…",
} as const;

export const overviewMessages = {
  hypotheses: "Hypotheses",
  hypothesis: (text: string, comparison: string) => `${text} (${comparison})`,
  primaryMetric: (metric: string) => `Primary metric: ${metric}`,
  design: "Design",
  budgets: "Budgets (fetched pages)",
  armNote: (scopes: string, llm: string) => `${scopes}; LLM: ${llm}`,
  resultFiles: "Result files on disk",
  amendments: "Amendments",
  noProtocol:
    "No study protocol has been written yet, so there are no hypotheses or arms to show. The graphs below are still available.",
  graph: (name: string) => `Graph: ${name}`,
  pagesAndEdges: "Pages / edges",
  pagesByLabel: "Pages by label",
  pagesByLabelNote: `${Object.values(GRADE_NAMES).join(" / ")}. The last two count as relevant.`,
  outDegree: "Out-degree mean / median / max",
  absentLinks: "Links to absent pages",
  absentLinksNote: "Zero means every link leads to a page of the graph.",
  unreachable: "Relevant pages unreachable from the seed",
  byDepth: (name: string) => `Pages of ${name} by depth`,
  depth: "Depth",
  pages: "Pages",
} as const;

export const resultsMessages = {
  threshold: "Relevance threshold",
  everyRelevant: "Every relevant page",
  targetOnly: `${GRADE_NAMES[2]} only`,
  noRuns: "No valid runs yet.",
  harvest: "Harvest@k",
  harvestHelp:
    "Share of the first k fetched pages that are relevant, mean over the runs that count (how many, in brackets). " +
    "Band: cascade 95% CI.",
  shortHelp: '"Short" counts runs that stopped well under their budget; check them on the Runs tab before averaging.',
  lineKey: "Line key",
  curvesAsTable: "The curves as a table",
  curvesTable: "Curves table",
  curvesCaption: "Share of the first k fetched pages that are relevant, mean over repeats",
  chart: (k: number, ranking: string) =>
    `Harvest rate against pages fetched, one line per arm. At k = ${String(k)}: ${ranking}. The table under the chart has the values.`,
  pagesFetched: "pages fetched (k)",
  shareRelevant: "share relevant",
  atK: (k: number) => `k = ${String(k)}`,
  armFigure: (arm: string, share: string) => `${arm}: ${share}`,
  armRanked: (arm: string, share: string) => `${arm} ${share}`,
  armRuns: (arm: string, runs: number) => `${arm} (${formatCount(runs)})`,
  summary: "Summary",
  summaryTable: "Summary table",
  arm: "Arm",
  runs: "Runs",
  atCheckpoint: (k: number) => `@${String(k)}`,
  withInterval: (mean: string, halfWidth: string) => `${mean} ±${halfWidth}`,
  perCall: "Relevant / call",
  perThousandTokens: "Relevant / 1k tokens",
  validity: "Valid / invalid",
  short: "Short",
} as const;
