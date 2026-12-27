/** The words of the fetch section's pictures. */
import { formatCount, formatRounded, plural } from "../../../shared/lib";

export const fetchMessages = {
  latency: "Assumed time per request (for the pictures only, not saved)",
  politeness: "Politeness at a glance",
  usesDraft: "Uses your draft, including values you have not saved yet.",
  rate: (perSecond: number) => `At most about ${formatRounded(perSecond, 2)} requests per second across all workers`,
  byDelay: "Set by the minimum delay and jitter.",
  byWorkers: (workers: number, latency: number) =>
    `Set by the ${formatCount(workers)} ${plural(workers, "worker", "workers")}, since each request takes ${formatRounded(latency, 2)} s.`,
  crawlTime: (pages: number, minutes: number) =>
    `A crawl of ${formatCount(pages)} pages takes at least ${formatRounded(minutes, 1)} minutes at this pace`,
  noTimeBound: (pages: number) => `A crawl of ${formatCount(pages)} pages has no time bound at this pace`,
  fetchOnly: "Only the fetch time: parsing, scoring and the LLM can make it slower.",
  inFlight: (requests: number) =>
    `Up to ${formatCount(requests)} ${plural(requests, "request", "requests")} in flight at once`,
  workersPlace: "Pipelines › Fetch › Workers.",
  attempts: (times: number) =>
    `A page that keeps failing is tried up to ${formatCount(times)} ${plural(times, "time", "times")}`,
  retriesPlace: "Retries › Max request retries, plus the first try.",
  pace: "How fast pages are requested, and what a 429 reply does",
  paceSummary: (rate: number, wait: number) =>
    `Steady pace about ${formatRounded(rate, 1)} requests per second. The longest a request waits is ${formatRounded(wait, 1)} s.`,
  burst: (requests: number) => `Site answers 429 for ${formatCount(requests)} requests in a row`,
  chart: (requests: number, seconds: number, wait: number) =>
    `Example of ${formatCount(requests)} requests over ${formatRounded(seconds, 1)} seconds. The wait before a request peaks at ${formatRounded(wait, 1)} seconds.`,
  wait: "Wait before each request (seconds)",
  perSecond: "Requests per second",
  time: "Time since the crawl started (seconds)",
  reading: (latency: number, jitter: number) =>
    `Shaded band: the 429 replies. Assumes each request takes ${formatRounded(latency, 2)} s and the jitter averages ${formatRounded(jitter, 2)} s. Backoff is shared by every worker, so this is the pace of the crawl as a whole.`,
  drag: " Drag the dashed line, or focus it and use the arrow keys, to change the minimum delay. The change is a draft until you save it.",
  delay: "Minimum delay between requests",
  seconds: (value: number) => `${formatRounded(value, 1)} seconds`,
} as const;
