import type { RunSummary } from "./api";

/** What people call a run: its blueprint, or its id when the recording does not name one. */
export const runName = (run: RunSummary) => run.blueprint_name ?? run.run_id;
