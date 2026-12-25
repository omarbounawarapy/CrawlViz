/** The words of the Benchmark page. */
import { formatCount, formatPercent, plural } from "../../shared/lib";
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

export const jobMessages = {
  title: "Run an arm",
  arm: "Arm",
  live: (arm: string) => `${arm} (live LLM)`,
  replayed: (arm: string) => `${arm}, replayed from the cache (no LLM)`,
  replaysExpansion: (arm: string) => `${arm} (replays its expansion)`,
  baselinesOnly: (arms: string[]) => `Baselines only: ${arms.join(", ")}`,
  graphFile: "Graph file",
  budget: "Budget (fetched pages)",
  repeats: "Repeats",
  repeatsNeeded: "Enter how many times to run it, at least 1.",
  llmCache: "LLM cache",
  llmCacheHint: "A replay and the cascade without the LLM read it; keep it the same for runs you compare.",
  runsFile: "Recorded runs file",
  noEstimate: (arm: string, cap: number) =>
    `No recorded run of "${arm}" to estimate tokens from (Groq's daily cap is ${formatCount(cap)}).`,
  estimate: (tokens: number, runs: number, arm: string, perPage: number) =>
    `About ${formatCount(tokens)} tokens, from ${formatCount(runs)} recorded ${plural(runs, "run", "runs")} of "${arm}" at ${formatCount(perPage)} per page`,
  shareOfCap: (share: number, cap: number) => `${formatPercent(share)} of Groq's daily cap of ${formatCount(cap)}.`,
  tooLarge: "Run in smaller pieces.",
  start: "Start run",
  analyze: "Run analysis",
  stop: "Stop",
  state: (state: string, elapsed: string) => `${state} · ${elapsed}`,
  resultFiles: (written: number, expected: number | null) =>
    `${formatCount(written)}${expected === null ? "" : ` of ${formatCount(expected)}`} result files written`,
  rateLimits: (lines: number) => `${formatCount(lines)} rate-limit ${plural(lines, "line", "lines")}`,
  output: "Job output",
} as const;

export const runsMessages = {
  title: "Runs",
  rowsShown: "Rows shown",
  replays: "Replays",
  invalid: "Invalid",
  refresh: "Refresh",
  help:
    "An invalid run did not do what it was started for, so it is in no average; its reason is in the last column. " +
    "A replay repeats a live run from stored answers and is not counted as another run.",
  table: "Runs table",
  caption: "Recorded runs. Choose an arm to see its visit order.",
  columns: ["Arm", "Repeat", "Budget", "Fetched", "Found", "@30", "Tokens", "Status"],
  replay: " (replay)",
  runLabel: (arm: string, replay: string, repeat: number) => `${arm}${replay}, repeat ${String(repeat)}`,
  invalidRun: "invalid",
  shortRun: "short",
} as const;

export const visitMessages = {
  relevant: (found: number, fetched: number) => `${formatCount(found)} relevant of ${formatCount(fetched)} fetched`,
  misses: (count: number) => `${formatCount(count)} replay cache ${plural(count, "miss", "misses")}`,
  short: "stopped well short of the budget, do not average with full repeats",
  picture: (positions: number[]) =>
    `Visit order, one cell per fetched page. ${
      positions.length > 0 ? `Relevant at positions ${positions.join(", ")}` : "No relevant page"
    }.`,
  cell: (position: number, page: string, grade: string) => `${String(position)}. ${page}: ${grade}`,
  key: "Cell key",
  asList: "Visit order as a list",
  listItem: (page: string, grade: string) => `${page}: ${grade}`,
  manifest: "Manifest and settings",
} as const;

export const graphMessages = {
  depth: "Depth from the seed",
  depthHint: (limit: number) => `Relevant pages are kept first; the view holds at most ${formatCount(limit)} pages.`,
  drawn: (shown: number, total: number, crossLinks: number) =>
    `${formatCount(shown)} of ${formatCount(total)} pages, drawn as a spanning tree from the seed (${formatCount(crossLinks)} other links not drawn).`,
  topic: (topic: string) => `Topic: ${topic}.`,
  scale:
    `Ring and number show the judge's label on a 0 to 100 scale: ${GRADE_NAMES[1]} prints 50, ${GRADE_NAMES[2]} prints 100, ` +
    `${GRADE_NAMES[0]} is unmarked. The legend's "how far it got" does not apply here; every page is shown as scored.`,
  page: (grade: string, depth: number) => `${grade} · depth ${String(depth)}`,
  links: (count: number, more: boolean) => ` · ${formatCount(count)}${more ? "+" : ""} links`,
  pageFailed: (reason: string) => `The page text could not be loaded: ${reason}`,
} as const;

/** The judge against a human, each figure as it is shown. */
interface AgreementFigures {
  n: number;
  sampled: number;
  agreement: string;
  kappa: string;
  low: string;
  high: string;
  precision: string;
  recall: string;
}

export const auditMessages = {
  lead:
    "Label each page without seeing the judge's answer. Keys 0, 1, 2 answer and move to the next item; Tab moves " +
    "between items; arrow keys change an answer; Backspace clears. Answers are saved as you go, apart from the " +
    "original audit. Annotator 2 labels the first 50 items only.",
  annotator: "Annotator",
  annotatorNumber: (number: string) => `Annotator ${number}`,
  rubric: "Rubric",
  answered: (done: number, total: number) => `${formatCount(done)} of ${formatCount(total)} answered`,
  unansweredOnly: "Unanswered only",
  nextUnanswered: "Next unanswered",
  cleared: (id: string) => `Item ${id} cleared.`,
  labelled: (id: string, label: number) => `Item ${id} labelled ${String(label)}.`,
  notSaved: (id: string, reason: string) => `The answer to item ${id} was not saved. ${reason}`,
  keys: "Keys 0, 1 and 2 answer the item in focus and move to the next; Backspace clears.",
  items: "Audit items",
  judgeAgainstYou: "Judge against you",
  noScore: (reason: string) => `No score yet: ${reason}`,
  agreement: (score: AgreementFigures) =>
    `${formatCount(score.n)} of ${formatCount(score.sampled)} annotated · binary agreement ${score.agreement} · ` +
    `kappa ${score.kappa} [${score.low}, ${score.high}] · relevant: precision ${score.precision}, recall ${score.recall}`,
  betweenAnnotators: (n: number, agreement: string, kappa: string, binaryKappa: string) =>
    `Annotator 2 against annotator 1 on ${formatCount(n)} items: agreement ${agreement}, kappa ${kappa} (binary ${binaryKappa}).`,
  confusion: "Judge label in rows, your label in columns",
  corner: "judge \\ human",
} as const;
