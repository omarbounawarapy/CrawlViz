import { useEffect, useState } from "react";
import { useApiMutation, useApiResource } from "../../shared/api";
import { fetchBenchmarkJob, startBenchmarkJob, stopBenchmarkJob } from "./api";
import type { BenchmarkJob, JsonObject } from "./replies";

const RUNNING_POLL_MS = 1500;
const IDLE_POLL_MS = 6000;
const NO_JOB: BenchmarkJob = { state: "idle", log: [] };

export interface BenchmarkJobControl {
  job: BenchmarkJob;
  running: boolean;
  /** A start or stop is on its way. */
  pending: boolean;
  /** Why the last start or stop was refused, or null. */
  error: Error | null;
  start: (kind: string, args: JsonObject) => Promise<void>;
  stop: () => Promise<void>;
}

/**
 * The benchmark job the backend runs (one at a time), polled, with its start and stop.
 * A start or stop shows its own reply until the next poll answers.
 */
export default function useBenchmarkJob(): BenchmarkJobControl {
  // A failed poll is not shown here: the app's own banner says when the backend is unreachable.
  const { data: polled, refetch } = useApiResource("job", fetchBenchmarkJob);
  const [reply, setReply] = useState<{ job: BenchmarkJob; replaces: BenchmarkJob | undefined } | null>(null);
  const job = (reply && reply.replaces === polled ? reply.job : polled) ?? NO_JOB;
  const { mutate, pending, error } = useApiMutation(async (send: () => Promise<BenchmarkJob>) => {
    setReply({ job: await send(), replaces: polled });
    refetch();
  });
  const running = job.state === "running";

  useEffect(() => {
    const id = setInterval(refetch, running ? RUNNING_POLL_MS : IDLE_POLL_MS);
    return () => {
      clearInterval(id);
    };
  }, [refetch, running]);

  // The failure is kept in `error` for the panel to show.
  const change = (send: () => Promise<BenchmarkJob>) => mutate(send).catch(() => undefined);
  return {
    job,
    running,
    pending,
    error,
    start: (kind, args) => change(() => startBenchmarkJob(kind, args)),
    stop: () => change(stopBenchmarkJob),
  };
}
