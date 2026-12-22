import { useEffect, useState } from "react";
import { useApiMutation, useApiResource } from "../../shared/api";
import { fetchBenchmarkJob, startBenchmarkJob, stopBenchmarkJob } from "./api";

const RUNNING_POLL_MS = 1500;
const IDLE_POLL_MS = 6000;
const NO_JOB = { state: "idle", log: [] };

/**
 * The benchmark job the backend runs (one at a time), polled, with its start and stop.
 * A start or stop shows its own reply until the next poll answers.
 */
export default function useBenchmarkJob() {
  // A failed poll is not shown here: the app's own banner says when the backend is unreachable.
  const { data: polled, refetch } = useApiResource("job", fetchBenchmarkJob);
  const [reply, setReply] = useState(null);
  const job = (reply && reply.replaces === polled ? reply.job : polled) ?? NO_JOB;
  const { mutate, pending, error } = useApiMutation(async (send) => {
    setReply({ job: await send(), replaces: polled });
    refetch();
  });
  const running = job.state === "running";

  useEffect(() => {
    const id = setInterval(refetch, running ? RUNNING_POLL_MS : IDLE_POLL_MS);
    return () => clearInterval(id);
  }, [refetch, running]);

  // The failure is kept in `error` for the panel to show.
  const change = (send) => mutate(send).catch(() => {});
  return {
    job,
    running,
    pending,
    error,
    start: (kind, args) => change(() => startBenchmarkJob(kind, args)),
    stop: () => change(stopBenchmarkJob),
  };
}
