import { useCallback, useReducer, useState } from "react";
import {
  crawlReducer,
  fetchStreamUrl,
  INITIAL_STATE,
  useBatchedDispatch,
  useCrawlEndCheck,
  useCrawlStream,
  useStatusBoard,
  type CrawlState,
  type LlmFacts,
} from "../features/crawl-session";
import type { CrawlSource } from "../features/inspector";
import { stopCrawl } from "../features/run";
import { fetchCrawlMode, modeLabel } from "../features/run-mode";
import { useRecordedRun, type RunSummary } from "../features/runs";
import { useApiResource } from "../shared/api";
import { useSampleCrawl } from "./sample/useSampleCrawl";

// A build made for another address opens that one; otherwise the backend says where the feed is.
const BUILT_IN_STREAM_URL = import.meta.env.VITE_WS_URL;
const findStreamUrl = BUILT_IN_STREAM_URL ? () => Promise.resolve(BUILT_IN_STREAM_URL) : fetchStreamUrl;

const sampleWanted = () => new URLSearchParams(window.location.search).has("demo");

function sourceOf(demoMode: boolean, recordedRun: RunSummary | null): CrawlSource {
  if (demoMode) return { kind: "sample" };
  return recordedRun ? { kind: "recorded", runId: recordedRun.run_id } : { kind: "live" };
}

/** The mode in words, null while nothing is shown or the mode is not known. */
function useModeLabel(state: CrawlState, live: boolean, recordedRun: RunSummary | null): string | null {
  // A recorded run states its own mode. The live feed closes with each crawl, so its state renews the question.
  const crawlMode = useApiResource(live ? `crawl-mode:${state.connectionStatus}` : null, fetchCrawlMode).data;
  const mode = recordedRun ? recordedRun.mode : live ? crawlMode : null;
  if (state.nodes.size === 0 || !mode) return null;
  const llm = state.subsystems.llm?.facts as LlmFacts | undefined;
  return modeLabel(mode, llm ?? { provider: null, model: recordedRun?.model ?? null });
}

export interface ShownCrawl {
  state: CrawlState;
  demoMode: boolean;
  recordedRun: RunSummary | null;
  /** The live feed is what is shown, not the sample or a recording. */
  live: boolean;
  source: CrawlSource;
  modeLabel: string | null;
  /** Rejects, leaving what is on screen, when the run cannot be loaded. */
  openRun: (run: RunSummary) => Promise<void>;
  closeRun: () => void;
  /** To call when a crawl was started: it takes over from whatever is on screen. */
  crawlStarted: () => void;
  stop: () => void;
  /** To call when the backend accepted the user's stop request. */
  userStopped: () => void;
  playSample: () => void;
  seek: (index: number) => void;
  exitReplay: () => void;
}

/**
 * The crawl on screen: the live feed, the sample, or a recorded run, with what can be done to it.
 * One reducer holds whichever it is, so every page reads the same state.
 */
export function useShownCrawl(): ShownCrawl {
  const [state, dispatch] = useReducer(crawlReducer, INITIAL_STATE);
  const [demoMode, setDemoMode] = useState(sampleWanted);
  const { run: recordedRun, open, close: closeRun } = useRecordedRun(dispatch);
  const live = !demoMode && !recordedRun;

  // Live events are applied once per frame; replay controls dispatch directly.
  const liveDispatch = useBatchedDispatch(dispatch);
  const expectFeed = useCrawlStream(liveDispatch, live ? findStreamUrl : null);
  useCrawlEndCheck(state, liveDispatch, { enabled: live });
  useStatusBoard(state.connectionStatus, liveDispatch, { enabled: live });
  useSampleCrawl(liveDispatch, demoMode);

  const userStopped = useCallback(() => {
    liveDispatch({ type: "__USER_STOPPED" });
  }, [liveDispatch]);
  const stop = useCallback(() => {
    stopCrawl()
      .then((reply) => {
        if (reply.stopped) userStopped();
      })
      // The API client announces an unreachable backend; the crawl then simply keeps running.
      .catch(() => undefined);
  }, [userStopped]);

  const crawlStarted = useCallback(() => {
    if (recordedRun) closeRun();
    expectFeed();
    if (!demoMode) return;
    setDemoMode(false);
    dispatch({ type: "__RESET" });
    // Without "?demo", so that a reload does not bring the sample back.
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }, [demoMode, expectFeed, recordedRun, closeRun]);

  const openRun = useCallback(
    async (run: RunSummary) => {
      await open(run);
      setDemoMode(false);
    },
    [open],
  );
  const playSample = useCallback(() => {
    setDemoMode(true);
  }, []);
  const seek = useCallback((index: number) => {
    dispatch({ type: "__REPLAY_SEEK", index });
  }, []);
  const exitReplay = useCallback(() => {
    dispatch({ type: "__REPLAY_EXIT" });
  }, []);

  return {
    state,
    demoMode,
    recordedRun,
    live,
    source: sourceOf(demoMode, recordedRun),
    modeLabel: useModeLabel(state, live, recordedRun),
    openRun,
    closeRun,
    crawlStarted,
    stop,
    userStopped,
    playSample,
    seek,
    exitReplay,
  };
}
