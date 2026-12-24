import { useState, useReducer, useCallback, useMemo, useEffect } from "react";
import {
  INITIAL_STATE,
  crawlReducer,
  deriveMetrics,
  fetchStreamUrl,
  useBatchedDispatch,
  useCrawlEndCheck,
  useCrawlStream,
  useStatusBoard,
} from "./features/crawl-session";
import { useDemoMode } from "./hooks/useDemoMode";
import { useRoute } from "./hooks/useRoute";

import FailedCrawlBanner from "./app/FailedCrawlBanner";
import GraphPage from "./app/GraphPage";
import PageSlot from "./app/PageSlot";
import Shell from "./app/Shell";
import { BackendDownBanner, SampleBanner } from "./app/banners";
import useApiDown from "./app/useApiDown";
import { BenchmarkPage, BlueprintManager, ConfigPage, DataExplorer, RunPage, RunsPage } from "./app/pages";
import { NodeInspector } from "./features/inspector";
import { fetchCrawlMode, modeLabel } from "./features/run-mode";
import { useApiResource } from "./shared/api";
import { stopCrawl } from "./features/run";
import { RecordedRunBanner, useRecordedRun } from "./features/runs";
import { NotFoundPage } from "./features/errors";

// A build made for another address opens that one; otherwise the backend says where the feed is.
const BUILT_IN_STREAM_URL = import.meta.env.VITE_WS_URL;
const findStreamUrl = BUILT_IN_STREAM_URL ? async () => BUILT_IN_STREAM_URL : fetchStreamUrl;

// Routes. The graph is home. The old #/overview, #/pipeline and #/timeline
// links still work: they land on the graph with the matching panel open.
const PAGE_ROUTES = new Set(["graph", "run", "runs", "blueprints", "data", "config", "benchmark"]);
const LEGACY_ROUTES = new Set(["overview", "pipeline", "timeline"]);
const SECTION_TITLES = {
  graph: "Graph",
  run: "Run a crawl",
  runs: "Runs",
  blueprints: "Blueprints",
  data: "Extracted data",
  config: "Configuration",
  benchmark: "Benchmark",
};

function initialDemo() {
  try {
    return new URLSearchParams(window.location.search).has("demo");
  } catch {
    return false;
  }
}

export default function App() {
  const { path, navigate } = useRoute();
  const route = path.replace(/^\//, "").split("/")[0] || "graph";
  const notFound = !PAGE_ROUTES.has(route) && !LEGACY_ROUTES.has(route);
  const activeSection = PAGE_ROUTES.has(route) ? route : notFound ? "none" : "graph";

  const [state, dispatch] = useReducer(crawlReducer, INITIAL_STATE);
  const [demoMode, setDemoMode] = useState(initialDemo);

  const [measuresOpen, setMeasuresOpen] = useState(route === "overview" || route === "pipeline");
  const [settingsWanted, setSettingsWanted] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(route === "timeline");

  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const selectedNode = selectedNodeId ? (state.nodes.get(selectedNodeId) ?? null) : null;
  const handleNodeClick = useCallback((node) => setSelectedNodeId(node.node_id), []);
  const [inspectorTab, setInspectorTab] = useState("overview");
  const handleShowSkipped = useCallback((link) => {
    setSelectedNodeId(link.parent_id);
    setInspectorTab("skipped");
  }, []);
  const handleClearSelection = useCallback(() => setSelectedNodeId(null), []);
  // Closing the annotation panel hands focus back to the page it described, not to <body>.
  const handleCloseInspector = useCallback(() => {
    const id = selectedNodeId;
    setSelectedNodeId(null);
    requestAnimationFrame(() => {
      const el = id && document.querySelector(`g.node-group[data-node-id="${CSS.escape(String(id))}"]`);
      (el || document.getElementById("main"))?.focus();
    });
  }, [selectedNodeId]);

  // Each section is its own page to the browser and to assistive tech (WCAG 2.4.2).
  useEffect(() => {
    const name = notFound ? "Page not found" : (SECTION_TITLES[activeSection] ?? "Graph");
    document.title = `${name} · CrawlViz`;
  }, [activeSection, notFound]);

  const apiDown = useApiDown();

  // Live events are applied once per frame; replay controls dispatch directly.
  const liveDispatch = useBatchedDispatch(dispatch);
  // The recorded run the Run page starts again with changes, or null for a blueprint file.
  const [repeatedRun, setRepeatedRun] = useState(null);
  const { run: recordedRun, open: openRun, close: closeRun } = useRecordedRun(dispatch);
  const live = !demoMode && !recordedRun;
  const expectFeed = useCrawlStream(liveDispatch, live ? findStreamUrl : null);
  useCrawlEndCheck(state, liveDispatch, { enabled: live });
  useStatusBoard(state.connectionStatus, liveDispatch, { enabled: live });
  useDemoMode(liveDispatch, demoMode);

  // Remember the stop as the user's once the backend accepted it. A failed request is shown by the
  // API banner (the client announces an unreachable backend); the crawl then simply keeps running.
  const handleUserStopped = useCallback(() => liveDispatch({ type: "__USER_STOPPED" }), [liveDispatch]);
  const handleStop = useCallback(() => {
    stopCrawl()
      .then((res) => {
        if (res?.stopped) handleUserStopped();
      })
      .catch(() => {});
  }, [handleUserStopped]);

  // A real crawl started while the sample plays takes over from it, also after a reload.
  const handleCrawlStarted = useCallback(() => {
    if (recordedRun) closeRun();
    setRepeatedRun(null);
    expectFeed();
    if (!demoMode) return;
    setDemoMode(false);
    dispatch({ type: "__RESET" });
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }, [demoMode, expectFeed, recordedRun, closeRun]);

  const handleOpenRun = useCallback(
    async (run) => {
      await openRun(run);
      setDemoMode(false);
      setSelectedNodeId(null);
      navigate("/graph");
    },
    [openRun, navigate],
  );

  const handleRerunStarted = useCallback(() => {
    handleCrawlStarted();
    setSelectedNodeId(null);
    navigate("/graph");
  }, [handleCrawlStarted, navigate]);

  const handleEditRun = useCallback(
    (run) => {
      setRepeatedRun(run);
      navigate("/run");
    },
    [navigate],
  );
  const dropRepeat = useCallback(() => setRepeatedRun(null), []);

  const handleSeek = useCallback((index) => dispatch({ type: "__REPLAY_SEEK", index }), []);
  const handleExitReplay = useCallback(() => dispatch({ type: "__REPLAY_EXIT" }), []);

  const metrics = useMemo(() => deriveMetrics(state), [state]);
  const navigateSection = useCallback((id) => navigate(`/${id}`), [navigate]);

  const onGraph = activeSection === "graph";

  // A recorded run states its own mode. The live feed closes with each crawl, so its state renews the question.
  const crawlMode = useApiResource(live ? `crawl-mode:${state.connectionStatus}` : null, fetchCrawlMode).data;
  const mode = state.nodes.size === 0 ? null : recordedRun ? recordedRun.mode : live ? crawlMode : null;
  const llm = state.subsystems.llm?.facts ?? { provider: null, model: recordedRun?.model ?? null };

  let crawlSource = { kind: "live" };
  if (demoMode) crawlSource = { kind: "sample" };
  else if (recordedRun) crawlSource = { kind: "recorded", runId: recordedRun.run_id };

  const inspector =
    onGraph && selectedNode ? (
      <NodeInspector
        node={selectedNode}
        detail={state.nodeDetails[selectedNode.node_id]}
        allNodes={state.nodes}
        errors={state.errors}
        eventLog={state.eventLog}
        source={crawlSource}
        running={state.status === "RUNNING"}
        tab={inspectorTab}
        onTabChange={setInspectorTab}
        onSelectNode={setSelectedNodeId}
        onClose={handleCloseInspector}
      />
    ) : null;

  // Only a crawl that runs can be changed, so the panel goes when it ends.
  const canChange = onGraph && live && state.status === "RUNNING";
  const settingsOpen = canChange && settingsWanted;
  const toggleSettings = () => setSettingsWanted((open) => !open);

  const summary = state.nodes.size > 0 ? `${metrics.nodes_fetched} fetched · ${state.nodes.size} found` : null;

  let banner = null;
  if (demoMode) banner = <SampleBanner />;
  else if (apiDown) banner = <BackendDownBanner />;
  else if (recordedRun && onGraph) banner = <RecordedRunBanner run={recordedRun} onClose={closeRun} />;
  const feedClosed = live && state.connectionStatus !== "CONNECTED";

  return (
    <Shell
      activeSection={activeSection}
      onNavigate={navigateSection}
      status={state.status}
      connectionStatus={demoMode ? "SAMPLE" : recordedRun ? "RECORDED" : state.connectionStatus}
      stopReason={state.status === "STOPPED" ? state.stop_reason : null}
      stoppedByUser={state.stopped_by_user}
      summary={onGraph ? summary : null}
      errorCount={state.errors.length}
      measuresOpen={onGraph ? measuresOpen : undefined}
      onToggleMeasures={onGraph ? () => setMeasuresOpen((o) => !o) : undefined}
      onShowErrors={() => {
        navigate("/graph");
        setMeasuresOpen(true);
      }}
      onStop={live ? handleStop : undefined}
      banner={
        <>
          {banner}
          {onGraph && feedClosed && <FailedCrawlBanner />}
        </>
      }
      inspector={inspector}
    >
      {onGraph && (
        <GraphPage
          state={state}
          metrics={metrics}
          mode={mode ? modeLabel(mode, llm) : null}
          recorded={recordedRun !== null}
          selectedNode={selectedNode}
          measuresOpen={measuresOpen}
          eventsOpen={eventsOpen}
          onSelectNode={handleNodeClick}
          onShowSkipped={handleShowSkipped}
          onClearSelection={handleClearSelection}
          onSeek={handleSeek}
          onExitReplay={handleExitReplay}
          onToggleEvents={() => setEventsOpen((o) => !o)}
          onRun={() => navigate("/run")}
          onDemo={() => setDemoMode(true)}
          settingsOpen={settingsOpen}
          onToggleSettings={canChange ? toggleSettings : undefined}
        />
      )}

      <PageSlot section={activeSection}>
        {activeSection === "run" && (
          <RunPage
            onNavigate={navigateSection}
            state={live ? state : null}
            metrics={metrics}
            onStarted={handleCrawlStarted}
            onUserStopped={handleUserStopped}
            repeat={repeatedRun}
            onRepeatDropped={dropRepeat}
          />
        )}
        {activeSection === "runs" && (
          <RunsPage onOpen={handleOpenRun} onStarted={handleRerunStarted} onEdit={handleEditRun} />
        )}
        {activeSection === "blueprints" && <BlueprintManager onNavigate={navigateSection} />}
        {activeSection === "data" && (
          <DataExplorer
            graphNodes={state.nodes}
            onOpenNode={(node) => {
              setSelectedNodeId(node.node_id);
              navigate("/graph");
            }}
          />
        )}
        {activeSection === "config" && <ConfigPage />}
        {activeSection === "benchmark" && <BenchmarkPage />}
      </PageSlot>
      {notFound && <NotFoundPage route={route} onNavigate={navigateSection} />}
    </Shell>
  );
}
