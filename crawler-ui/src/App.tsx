import { useCallback, useMemo, useState } from "react";
import { deriveMetrics, type CrawlFigures } from "./features/crawl-session";
import { NotFoundPage } from "./features/errors";
import { NodeInspector } from "./features/inspector";
import { RecordedRunBanner, type RunSummary } from "./features/runs";
import { formatCount } from "./shared/lib";
import CrawlStatusBar, { type FeedStatus } from "./app/CrawlStatusBar";
import FailedCrawlBanner from "./app/FailedCrawlBanner";
import GraphPage from "./app/GraphPage";
import OtherPages from "./app/OtherPages";
import PageSlot from "./app/PageSlot";
import Shell from "./app/Shell";
import { BackendDownBanner, SampleBanner } from "./app/banners";
import { appMessages } from "./app/messages";
import useApiDown from "./app/useApiDown";
import { usePageSelection, type PageSelection } from "./app/usePageSelection";
import { useSection, type CurrentSection } from "./app/useSection";
import { useShownCrawl, type ShownCrawl } from "./app/useShownCrawl";

function feedStatus({ demoMode, recordedRun, state }: ShownCrawl): FeedStatus {
  if (demoMode) return "SAMPLE";
  return recordedRun ? "RECORDED" : state.connectionStatus;
}

/** The strips under the top rule, the most pressing one only; why a crawl failed comes on top of it. */
function Banners({ crawl, onGraph }: { crawl: ShownCrawl; onGraph: boolean }) {
  const { demoMode, recordedRun, live, state } = crawl;
  const apiDown = useApiDown();
  const feedClosed = live && state.connectionStatus !== "CONNECTED";
  return (
    <>
      {demoMode && <SampleBanner />}
      {!demoMode && apiDown && <BackendDownBanner />}
      {!demoMode && !apiDown && recordedRun && onGraph && (
        <RecordedRunBanner run={recordedRun} onClose={crawl.closeRun} />
      )}
      {onGraph && feedClosed && <FailedCrawlBanner />}
    </>
  );
}

function Annotation({ crawl, selection }: { crawl: ShownCrawl; selection: PageSelection }) {
  const { state } = crawl;
  if (!selection.page) return null;
  return (
    <NodeInspector
      node={selection.page}
      detail={state.nodeDetails[selection.page.node_id]}
      allNodes={state.nodes}
      errors={state.errors}
      eventLog={state.eventLog}
      source={crawl.source}
      running={state.status === "RUNNING"}
      tab={selection.tab}
      onTabChange={selection.setTab}
      onSelectNode={selection.selectId}
      onClose={selection.close}
    />
  );
}

/** Which panels of the graph page are open. An old address opens the panel its page became. */
function useGraphPanels(panel: CurrentSection["panel"]) {
  const [measuresOpen, setMeasuresOpen] = useState(panel === "overview" || panel === "pipeline");
  const [eventsOpen, setEventsOpen] = useState(panel === "timeline");
  const [settingsWanted, setSettingsWanted] = useState(false);
  return {
    measuresOpen,
    eventsOpen,
    settingsWanted,
    openMeasures: () => {
      setMeasuresOpen(true);
    },
    toggleMeasures: () => {
      setMeasuresOpen((open) => !open);
    },
    toggleEvents: () => {
      setEventsOpen((open) => !open);
    },
    toggleSettings: () => {
      setSettingsWanted((open) => !open);
    },
  };
}

/** What the runs page and the run page do to the crawl on screen, and where that leads. */
function useRunActions(crawl: ShownCrawl, selection: PageSelection, goTo: CurrentSection["goTo"]) {
  const [repeatedRun, setRepeatedRun] = useState<RunSummary | null>(null);
  const { openRun, crawlStarted } = crawl;
  const { clear } = selection;

  const onRepeatDropped = useCallback(() => {
    setRepeatedRun(null);
  }, []);
  const onStarted = useCallback(() => {
    setRepeatedRun(null);
    crawlStarted();
  }, [crawlStarted]);
  const showGraph = useCallback(() => {
    clear();
    goTo("graph");
  }, [clear, goTo]);
  const onOpenRun = useCallback(
    async (run: RunSummary) => {
      await openRun(run);
      showGraph();
    },
    [openRun, showGraph],
  );
  const onRerunStarted = useCallback(() => {
    onStarted();
    showGraph();
  }, [onStarted, showGraph]);
  const onEditRun = useCallback(
    (run: RunSummary) => {
      setRepeatedRun(run);
      goTo("run");
    },
    [goTo],
  );
  return { repeatedRun, onRepeatDropped, onStarted, onOpenRun, onRerunStarted, onEditRun };
}

interface StatusProps {
  crawl: ShownCrawl;
  metrics: CrawlFigures;
  panels: ReturnType<typeof useGraphPanels>;
  onGraph: boolean;
  goTo: CurrentSection["goTo"];
}

function StatusBar({ crawl, metrics, panels, onGraph, goTo }: StatusProps) {
  const { state } = crawl;
  const figures =
    onGraph && state.nodes.size > 0
      ? appMessages.status.figures(formatCount(metrics.nodes_fetched), formatCount(state.nodes.size))
      : null;
  return (
    <CrawlStatusBar
      crawl={state}
      feed={feedStatus(crawl)}
      figures={figures}
      errorCount={state.errors.length}
      measuresOpen={panels.measuresOpen}
      onToggleMeasures={onGraph ? panels.toggleMeasures : undefined}
      onShowErrors={() => {
        goTo("graph");
        panels.openMeasures();
      }}
      onStop={crawl.live ? crawl.stop : undefined}
    />
  );
}

export default function App() {
  const { route, section, panel, goTo } = useSection();
  const crawl = useShownCrawl();
  const { state, live } = crawl;
  const selection = usePageSelection(state.nodes);
  const panels = useGraphPanels(panel);
  const runs = useRunActions(crawl, selection, goTo);
  const metrics = useMemo(() => deriveMetrics(state), [state]);

  const onGraph = section === "graph";
  // Only a crawl that runs can be changed, so the panel goes when it ends.
  const canChange = live && state.status === "RUNNING";

  return (
    <Shell
      activeSection={section}
      onNavigate={goTo}
      alertOn={state.errors.length > 0 ? "run" : null}
      // The crawl and its feed mean nothing on the pages that only read the API.
      status={
        (onGraph || section === "run") && (
          <StatusBar crawl={crawl} metrics={metrics} panels={panels} onGraph={onGraph} goTo={goTo} />
        )
      }
      banner={<Banners crawl={crawl} onGraph={onGraph} />}
      inspector={onGraph && <Annotation crawl={crawl} selection={selection} />}
    >
      {onGraph && (
        <GraphPage
          state={state}
          metrics={metrics}
          mode={crawl.modeLabel}
          recorded={crawl.recordedRun !== null}
          selectedNode={selection.page}
          measuresOpen={panels.measuresOpen}
          eventsOpen={panels.eventsOpen}
          settingsOpen={canChange && panels.settingsWanted}
          onSelectNode={selection.select}
          onShowSkipped={selection.showSkipped}
          onClearSelection={selection.clear}
          onSeek={crawl.seek}
          onExitReplay={crawl.exitReplay}
          onToggleEvents={panels.toggleEvents}
          onToggleSettings={canChange ? panels.toggleSettings : undefined}
          onRun={() => {
            goTo("run");
          }}
          onDemo={crawl.playSample}
        />
      )}
      <PageSlot section={section ?? route}>
        <OtherPages
          section={section}
          goTo={goTo}
          state={state}
          metrics={metrics}
          live={live}
          {...runs}
          onUserStopped={crawl.userStopped}
          onOpenPage={(page) => {
            selection.select(page);
            goTo("graph");
          }}
        />
      </PageSlot>
      {section === null && <NotFoundPage route={route} onNavigate={goTo} />}
    </Shell>
  );
}
