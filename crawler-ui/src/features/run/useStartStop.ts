import { useEffect, useRef, useState } from "react";
import { UnreachableError } from "../../shared/api";
import { stopCrawl } from "./api";
import { runMessages as copy } from "./messages";

// Long enough to read that the crawl started before the graph takes over.
const SHOW_GRAPH_AFTER_MS = 900;

/** What the page says about the last thing asked of it. */
export interface Outcome {
  ok: boolean;
  text: string;
}

export function failureOf(reason: unknown): Outcome {
  const text = reason instanceof Error ? reason.message : String(reason);
  return { ok: false, text: reason instanceof UnreachableError ? copy.unreachable(text) : text };
}

export interface StartStopOptions {
  /** What the crawl is called when the page says that it started. */
  crawlName: string;
  /** Sends the start; rejects with the reason it was refused. */
  start: () => Promise<unknown>;
  onStarted: () => void;
  onStopped: () => void;
  showGraph: () => void;
  /** Either request was answered, so the crawl's status can have changed. */
  onAnswered: () => void;
}

/** Starting and stopping a crawl from the page, one request at a time, and how the last one went. */
export function useStartStop({ crawlName, start, onStarted, onStopped, showGraph, onAnswered }: StartStopOptions) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [pending, setPending] = useState(false);
  const graphTimer = useRef<number | undefined>(undefined);
  // Someone who leaves for another page before the graph is shown stays on that page.
  useEffect(
    () => () => {
      window.clearTimeout(graphTimer.current);
    },
    [],
  );

  const attempt = async (action: () => Promise<Outcome>) => {
    setPending(true);
    setOutcome(null);
    try {
      setOutcome(await action());
    } catch (reason: unknown) {
      setOutcome(failureOf(reason));
    } finally {
      setPending(false);
    }
  };

  const handleStart = () =>
    void attempt(async () => {
      await start();
      onStarted();
      onAnswered();
      graphTimer.current = window.setTimeout(showGraph, SHOW_GRAPH_AFTER_MS);
      return { ok: true, text: copy.started(crawlName) };
    });

  const handleStop = () =>
    void attempt(async () => {
      const { stopped } = await stopCrawl();
      onAnswered();
      if (stopped) onStopped();
      return { ok: true, text: stopped ? copy.stopped : copy.nothingToStop };
    });

  return { outcome, pending, handleStart, handleStop };
}
