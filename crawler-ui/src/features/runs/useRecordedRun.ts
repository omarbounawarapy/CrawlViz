import { useCallback, useEffect, useState } from "react";
import { fetchRunEvents, type RecordedEvent, type RunSummary } from "./api";

type Dispatch = (action: { type: string; [key: string]: unknown }) => void;

interface OpenedRun {
  run: RunSummary;
  events: RecordedEvent[];
}

export interface RecordedRun {
  /** The run on screen in place of the live crawl, or null. */
  run: RunSummary | null;
  /** Load a run and show it. Rejects, leaving what is on screen, when it cannot be loaded. */
  open: (run: RunSummary) => Promise<void>;
  /** Go back to the live crawl. */
  close: () => void;
}

const MS_PER_SECOND = 1000;

/** The messages with the time each was sent as its time of arrival, which the timeline shows. */
function atRecordedTimes(run: RunSummary, events: RecordedEvent[]): RecordedEvent[] {
  let sentAt = run.started_at;
  return events.map((event) => {
    if (typeof event.ts === "number") sentAt = event.ts;
    return { ...event, _receivedAt: sentAt * MS_PER_SECOND };
  });
}

/**
 * Shows a recorded run through the crawl reducer, as if its messages had just arrived.
 *
 * While `run` is set the app must keep the live feed closed. The messages go in one frame after
 * that, behind any live message that was still queued, so the two crawls never mix.
 */
export function useRecordedRun(dispatch: Dispatch): RecordedRun {
  const [opened, setOpened] = useState<OpenedRun | null>(null);

  useEffect(() => {
    if (!opened) return undefined;
    const { run, events } = opened;
    const frame = requestAnimationFrame(() => {
      dispatch({ type: "__RESET" });
      dispatch({ type: "__BATCH", events });
      // The recording stops where the crawl was cut off; without this it would seem to run on.
      if (run.end_reason === null && !run.recording) {
        dispatch({ type: "__WS_DISCONNECTED" });
        dispatch({ type: "__CRAWL_ENDED", crawl_state: null });
      }
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [opened, dispatch]);

  const open = useCallback(async (run: RunSummary) => {
    setOpened({ run, events: atRecordedTimes(run, await fetchRunEvents(run.run_id)) });
  }, []);

  const close = useCallback(() => {
    setOpened(null);
    dispatch({ type: "__RESET" });
  }, [dispatch]);

  return { run: opened?.run ?? null, open, close };
}
