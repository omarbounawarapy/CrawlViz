import { useState, useCallback, useMemo, useEffect } from "react";
import { deriveMetrics } from "./features/crawl-session";
import { useRoute } from "./hooks/useRoute";

import FailedCrawlBanner from "./app/FailedCrawlBanner";
import GraphPage from "./app/GraphPage";
import PageSlot from "./app/PageSlot";
import Shell from "./app/Shell";
import { BackendDownBanner, SampleBanner } from "./app/banners";
import useApiDown from "./app/useApiDown";
import { useShownCrawl } from "./app/useShownCrawl";
import { BenchmarkPage, BlueprintManager, ConfigPage, DataExplorer, RunPage, RunsPage } from "./app/pages";
import { NodeInspector } from "./features/inspector";
import { RecordedRunBanner } from "./features/runs";
import { NotFoundPage } from "./features/errors";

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

export default function App() {
  const { path, navigate } = useRoute();
  const route = path.replace(/^\//, "").split("/")[0] || "graph";
  const notFound = !PAGE_ROUTES.has(route) && !LEGACY_ROUTES.has(route);
  const activeSection = PAGE_ROUTES.has(route) ? route : notFound ? "none" : "graph";

  const crawl = useShownCrawl();
  const { state, demoMode, recordedRun, live } = crawl;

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

  // The recorded run the Run page starts again with changes, or null for a blueprint file.
  const [repeatedRun, setRepeatedRun] = useState(null);
  const { openRun, crawlStarted } = crawl;
  const handleCrawlStarted = useCallback(() => {
    setRepeatedRun(null);
    crawlStarted();
  }, [crawlStarted]);

  const handleOpenRun = useCallback(
    async (run) => {
      await openRun(run);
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

  const metrics = useMemo(() => deriveMetrics(state), [state]);
  const navigateSection = useCallback((id) => navigate(`/${id}`), [navigate]);

  const onGraph = activeSection === "graph";

  const inspector =
    onGraph && selectedNode ? (
      <NodeInspector
        node={selectedNode}
        detail={state.nodeDetails[selectedNode.node_id]}
        allNodes={state.nodes}
        errors={state.errors}
        eventLog={state.eventLog}
        source={crawl.source}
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
  else if (recordedRun && onGraph) banner = <RecordedRunBanner run={recordedRun} onClose={crawl.closeRun} />;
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
      onStop={live ? crawl.stop : undefined}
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
          mode={crawl.modeLabel}
          recorded={recordedRun !== null}
          selectedNode={selectedNode}
          measuresOpen={measuresOpen}
          eventsOpen={eventsOpen}
          onSelectNode={handleNodeClick}
          onShowSkipped={handleShowSkipped}
          onClearSelection={handleClearSelection}
          onSeek={crawl.seek}
          onExitReplay={crawl.exitReplay}
          onToggleEvents={() => setEventsOpen((o) => !o)}
          onRun={() => navigate("/run")}
          onDemo={crawl.playSample}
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
            onUserStopped={crawl.userStopped}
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
