/**
 * The wait before each request. Mirrors the per-host pacer the worker loop reserves a slot from
 * (HostPacer in src/crawlviz/fetch/host_pacer.py): per host, wait = max(min_delay - latency, 0)
 * + backoff (+ jitter); backoff grows on 429, decays otherwise.
 */
import type { FetchSettings } from "../crawlSettings";

/** How a request ended: answered, told to slow down, or failed for another reason. */
export type Outcome = "ok" | "429" | "fail";

type BackoffSettings = Omit<FetchSettings, "respect_robots" | "jitter_max">;
type PaceSettings = Pick<FetchSettings, "min_delay" | "jitter_max">;

export const DEFAULT_LATENCY = 0.3;
const RATE_WINDOW = 10;
const SHORTEST_SPAN = 3;
const SHORTEST_GAP = 0.001;

function nextBackoff(backoff: number, outcome: Outcome, cfg: BackoffSettings): number {
  if (outcome === "fail") return Math.max(backoff * cfg.backoff_failure_decay, 0);
  if (outcome === "ok") return Math.max(backoff * cfg.backoff_success_decay, 0);
  return backoff === 0 ? cfg.backoff_start : Math.min(backoff * cfg.backoff_growth, cfg.backoff_max);
}

/** The wait before each request, jitter left out. `latency` is how long a request itself takes. */
export function simulate(outcomes: Outcome[], cfg: BackoffSettings, latency = 0): number[] {
  let backoff = 0;
  return outcomes.map((outcome, index) => {
    const sinceLast = index === 0 ? Infinity : latency;
    const wait = Math.max(cfg.min_delay - sinceLast, 0) + backoff;
    backoff = nextBackoff(backoff, outcome, cfg);
    return wait;
  });
}

/** `count` requests with `burst` 429s in a row starting at request `at`. */
export const scenario = (count: number, burst: number, at = Math.floor(count / 3)): Outcome[] =>
  Array.from({ length: count }, (_, index) => (index >= at && index < at + burst ? "429" : "ok"));

export interface TimedRequest {
  /** When it starts, in seconds. */
  t: number;
  wait: number;
  outcome: Outcome;
  /** Requests per second over the seconds before it. */
  rate: number;
}

/** The expected value of a random pause between 0 and `jitter_max`. */
const meanJitter = ({ jitter_max }: PaceSettings) => jitter_max / 2;

/** When each request starts, the wait before it, and the rate over a trailing window. */
export function timeline(
  outcomes: Outcome[],
  cfg: BackoffSettings & PaceSettings,
  latency = DEFAULT_LATENCY,
): TimedRequest[] {
  const waits = simulate(outcomes, cfg, latency).map((wait) => wait + meanJitter(cfg));
  const starts: number[] = [];
  return outcomes.map((outcome, index) => {
    const wait = waits[index] ?? 0;
    const t = index === 0 ? 0 : (starts[index - 1] ?? 0) + Math.max(wait, latency);
    starts.push(t);
    const recent = starts.filter((start) => t - start <= RATE_WINDOW);
    const span = Math.max(t - (recent[0] ?? t), SHORTEST_SPAN);
    return { t, wait, outcome, rate: recent.length / span };
  });
}

/** The headline numbers under the chart: requests per second at a steady pace, and the longest wait. */
export function summary(
  cfg: PaceSettings & Pick<FetchSettings, "backoff_max">,
  latency = DEFAULT_LATENCY,
): { steadyRate: number; worstWait: number } {
  const gap = Math.max(cfg.min_delay, latency) + meanJitter(cfg);
  return { steadyRate: 1 / Math.max(gap, SHORTEST_GAP), worstWait: cfg.min_delay + cfg.backoff_max + cfg.jitter_max };
}

export interface Politeness {
  requestsPerSecond: number;
  inFlight: number;
  attempts: number;
  limitedBy: "min_delay" | "workers";
}

/**
 * The fetch settings in plain numbers: the most requests per second the crawl can make, the most
 * in flight at once, and how many times one page can be tried. The rate is the lower of the
 * global pace (the shortest pause plus half the jitter, on average) and what the workers can
 * sustain while each request takes `latency`.
 */
export function politeness(
  cfg: Parameters<typeof summary>[0],
  { workers, maxRetries }: { workers: number; maxRetries: number },
  latency = DEFAULT_LATENCY,
): Politeness {
  const { steadyRate } = summary(cfg, latency);
  const workerRate = workers / Math.max(latency, SHORTEST_GAP);
  return {
    requestsPerSecond: Math.min(steadyRate, workerRate),
    inFlight: workers,
    attempts: maxRetries + 1,
    limitedBy: steadyRate <= workerRate ? "min_delay" : "workers",
  };
}
