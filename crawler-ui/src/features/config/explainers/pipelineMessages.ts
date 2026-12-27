/** The words of the pipeline's picture. */
import { formatCount, plural } from "../../../shared/lib";

export const pipelineMessages = {
  title: "How the pipeline moves a page",
  exportStage: "Export",
  batch: (rows: number) => `batch of ${formatCount(rows)} ${plural(rows, "row", "rows")}`,
  workers: (count: number) => `${formatCount(count)} ${plural(count, "worker", "workers")}`,
  bounded: (size: number) => `queue up to ${formatCount(size)}`,
  unbounded: "queue unbounded",
  waiting: (count: number) => `${formatCount(count)} waiting now`,
  stages: (all: number, fetching: number, scoring: number) =>
    `${formatCount(all)} stages: ${formatCount(fetching)} on the fetch path, ${formatCount(scoring)} scoring and ordering the queue, plus retry and debug.`,
  path: "Top row: a page is fetched, its links extracted, filtered, transformed and exported. Middle row: scored, ordered in the queue of pages still to visit, and stored. Bottom row: a failed fetch or score goes to retry, which sends it back to fetch or scoring; debugging is a side channel that writes the trace.",
  speed:
    "Workers set the speed: more workers drain a stage faster and hold more work in memory at once. A queue bound caps the memory of a stage: once it is full, the stage before it waits, so the crawl slows instead of memory growing. Edit the workers and bounds in the table below. While a crawl runs, each box also shows the items waiting in its queue.",
} as const;
