/**
 * The replies of the `/benchmark` routes, written by hand after `api/schemas/benchmark.py`
 * until the types are generated. A figure is null when there is nothing to measure it on.
 */

/** A part of a record that keeps the shape of its own file. */
export type JsonObject = Record<string, unknown>;

/** One recorded run. `found` counts the relevant pages among the `fetched` ones. */
export interface BenchmarkRunSummary {
  name: string;
  policy: string;
  rep: number;
  budget: number;
  valid: boolean;
  status: string;
  replay: boolean;
  fetched: number;
  found: number;
  harvest30: number | null;
  input_tokens: number;
  output_tokens: number;
  replay_misses: number;
  problems: string[];
  /** It stopped well under its budget. */
  short: boolean;
}

/** A run with the pages it fetched, in order, and the label of each. */
export interface BenchmarkRun extends BenchmarkRunSummary {
  sequence: string[];
  labels: number[];
  manifest: JsonObject;
  settings: JsonObject;
}

export interface CurvePoint {
  k: number;
  mean: number | null;
  ci95: number | null;
}

/** The mean curve of one arm over its runs, and what its answers cost. */
export interface ArmCurve {
  runs: number;
  /** One point per fetched page: the point of k is at index k - 1. */
  points: CurvePoint[];
  short: number;
  rel_per_call: number | null;
  rel_per_1k_tokens: number | null;
}

export type ArmCurves = Record<string, ArmCurve>;

export interface BenchmarkCurves {
  series: ArmCurves;
  validity: Record<string, { valid: number; invalid: number }>;
}

/** What the experiment protocol states; its lists are empty when there is no protocol file. */
export interface ProtocolSummary {
  hypotheses: { id: string; text: string; comparison: string }[];
  arms: { arm: string; repeats: string; scopes: string; llm: string }[];
  budgets: number[];
  models: { role: string; provider: string; model: string }[];
  primary_metric: string;
  amendments: { title: string; body: string }[];
}

export interface GraphOverview {
  pages: number;
  edges: number;
  absent_links: number;
  out_degree: { mean: number; median: number; max: number };
  /** Pages per label; a label no page has can be absent. */
  labels: Partial<Record<number, number>>;
  relevant_unreachable: number;
  depth: { depth: number; pages: number; label1: number; label2: number }[];
}

export interface BenchmarkOverview {
  protocol: ProtocolSummary;
  graphs: Record<string, GraphOverview>;
  runs: number;
}

/** A page of a frozen graph; `parent` is the page it is first reached from. */
export interface FrozenGraphNode {
  id: string;
  parent: string | null;
  title: string;
  label: number;
  depth: number;
}

/** The part of a frozen graph around its seed page. `cross_links` are not drawn. */
export interface FrozenGraph {
  topic: string;
  total: number;
  shown: number;
  cross_links: number;
  nodes: FrozenGraphNode[];
}

export interface FrozenPage {
  id: string;
  text: string;
  links: JsonObject[];
}

/** Tokens a budget would cost, for the arms that have recorded runs. */
export interface TokenEstimate {
  arms: Partial<Record<string, { tokens_per_page: number; runs: number; tokens_for_budget: number }>>;
}

/** A page to label. It never carries the judge's label, so the audit stays blind. */
export interface AuditItem {
  id: string;
  title: string;
  excerpt: string;
  human_label: number | null;
}

export interface Audit {
  items: AuditItem[];
}

export interface AnnotatorAgreement {
  n: number;
  agreement: number | null;
  kappa: number | null;
  agreement_binary: number | null;
  kappa_binary: number | null;
}

/** The judge against a human. Confusion rows are the judge, columns the human. */
export interface AuditScoreReply extends AnnotatorAgreement {
  sampled: number;
  confusion: number[][];
  kappa_ci: (number | null)[];
  relevant_precision: number | null;
  relevant_recall: number | null;
  human_vs_annotator1: AnnotatorAgreement | null;
}

/** The current or last job; only `state` and `log` when none has run. */
export interface BenchmarkJob {
  state: string;
  log: string[];
  command?: string | null;
  /** Seconds since the start, or how long the job took. */
  elapsed?: number | null;
  expected_results?: number | null;
  new_results?: string[] | null;
  rate_limit_mentions?: number | null;
}
