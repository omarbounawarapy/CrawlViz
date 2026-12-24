import { useCallback, useReducer, useState } from "react";
import {
  INITIAL_STATE,
  crawlReducer,
  fetchStreamUrl,
  useBatchedDispatch,
  useCrawlEndCheck,
  useCrawlStream,
  useStatusBoard,
} from "../features/crawl-session";
import { stopCrawl } from "../features/run";
import { fetchCrawlMode, modeLabel } from "../features/run-mode";
import { useRecordedRun } from "../features/runs";
import { useSampleCrawl } from "./sample/useSampleCrawl";
import { useApiResource } from "../shared/api";

// A build made for another address opens that one; otherwise the backend says where the feed is.
const BUILT_IN_STREAM_URL = import.meta.env.VITE_WS_URL;
const findStreamUrl = BUILT_IN_STREAM_URL ? async () => BUILT_IN_STREAM_URL : fetchStreamUrl;

function sampleWanted() {
  try {
    return new URLSearchParams(window.location.search).has("demo");
  } catch {
    return false;
  }
}

function sourceOf(demoMode, recordedRun) {
  if (demoMode) return { kind: "sample" };
  return recordedRun ? { kind: "recorded", runId: recordedRun.run_id } : { kind: "live" };
}

/** The mode in words, null while nothing is shown or the mode is not known. */
function useModeLabel(state, live, recordedRun) {
  // A recorded run states its own mode. The live feed closes with each crawl, so its state renews the question.
  const crawlMode = useApiResource(live ? `crawl-mode:${state.connectionStatus}` : null, fetchCrawlMode).data;
  const mode = recordedRun ? recordedRun.mode : live ? crawlMode : null;
  if (state.nodes.size === 0 || !mode) return null;
  return modeLabel(mode, state.subsystems.llm?.facts ?? { provider: null, model: recordedRun?.model ?? null });
}

/**
 * The crawl on screen: the live feed, the sample, or a recorded run, with what can be done to it.
 * One reducer holds whichever it is, so every page reads the same state.
 */
export function useShownCrawl() {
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

  // Remember the stop as the user's once the backend accepted it. A failed request is shown by the
  // API banner (the client announces an unreachable backend); the crawl then simply keeps running.
  const userStopped = useCallback(() => liveDispatch({ type: "__USER_STOPPED" }), [liveDispatch]);
  const stop = useCallback(() => {
    stopCrawl()
      .then((res) => {
        if (res?.stopped) userStopped();
      })
      .catch(() => {});
  }, [userStopped]);

  // A real crawl started while the sample plays takes over from it, also after a reload.
  const crawlStarted = useCallback(() => {
    if (recordedRun) closeRun();
    expectFeed();
    if (!demoMode) return;
    setDemoMode(false);
    dispatch({ type: "__RESET" });
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }, [demoMode, expectFeed, recordedRun, closeRun]);

  const openRun = useCallback(
    async (run) => {
      await open(run);
      setDemoMode(false);
    },
    [open],
  );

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
    playSample: useCallback(() => setDemoMode(true), []),
    seek: useCallback((index) => dispatch({ type: "__REPLAY_SEEK", index }), []),
    exitReplay: useCallback(() => dispatch({ type: "__REPLAY_EXIT" }), []),
  };
}
