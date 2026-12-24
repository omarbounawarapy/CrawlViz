import type { CrawlFigures, CrawlPage, CrawlState } from "../features/crawl-session";
import { GraphView } from "../features/graph";
import { HealthStrip } from "../features/health";
import { LiveSettingsDrawer } from "../features/live-settings";
import { RunSummaryCard } from "../features/run-summary";
import { TimelinePage as TimelineDock } from "../features/timeline";
import { Button, classNames } from "../shared/ui";
import { pathOf } from "../utils/formatters";
import EmptyCanvas from "./EmptyCanvas";
import styles from "./GraphPage.module.css";
import MeasuresDrawer from "./MeasuresDrawer";
import { appMessages } from "./messages";

const copy = appMessages.graph;

export interface GraphPageProps {
  state: CrawlState;
  metrics: CrawlFigures;
  /** How the crawl on screen runs, in words; null when that is not known. */
  mode: string | null;
  /** The crawl is a finished recording. */
  recorded: boolean;
  selectedNode: CrawlPage | null;
  measuresOpen: boolean;
  eventsOpen: boolean;
  settingsOpen: boolean;
  onSelectNode: (page: Pick<CrawlPage, "node_id">) => void;
  onShowSkipped: (link: { parent_id: string }) => void;
  onClearSelection: () => void;
  onSeek: (index: number) => void;
  onExitReplay: () => void;
  onToggleEvents: () => void;
  /** Missing when the crawl's settings cannot be changed now. */
  onToggleSettings?: () => void;
  onRun: () => void;
  onDemo: () => void;
}

/** What each part of the crawl is doing and, once it has ended, what it achieved. */
function CrawlReport(props: GraphPageProps) {
  const { state, metrics, mode, settingsOpen, onSelectNode, onToggleSettings } = props;
  const ended = state.status === "STOPPED" || state.status === "FAILED";
  return (
    <>
      <HealthStrip
        subsystems={state.subsystems}
        running={state.status === "RUNNING"}
        mode={mode}
        action={
          onToggleSettings && (
            <Button aria-expanded={settingsOpen} onClick={onToggleSettings}>
              {copy.changeSettings}
            </Button>
          )
        }
      />
      {ended && state.nodes.size > 0 && <RunSummaryCard state={state} metrics={metrics} onSelectPage={onSelectNode} />}
    </>
  );
}

function Plate(props: GraphPageProps) {
  const { state, selectedNode, onSelectNode, onShowSkipped, onClearSelection, onRun, onDemo } = props;
  const empty = state.nodes.size === 0;
  const replaying = state._replayIndex !== null;
  return (
    <div className={styles.plate}>
      {/* Selecting a page opens its annotation beside the plate; say so, focus stays on the page. */}
      <p role="status" className="sr-only">
        {selectedNode && copy.annotationShown(pathOf(selectedNode.url) || selectedNode.url)}
      </p>
      <GraphView
        nodes={state.nodes}
        edges={state.edges}
        candidates={state.candidates}
        replayIndex={state._replayIndex}
        onNodeClick={onSelectNode}
        onSkippedClick={onShowSkipped}
        onBackgroundClick={onClearSelection}
        selectedNodeId={selectedNode?.node_id ?? null}
        heading={empty ? undefined : copy.heading}
        annotationId="inspector"
      />
      {empty && !replaying && <EmptyCanvas onRun={onRun} onDemo={onDemo} />}
      {empty && replaying && <p className={styles.nothing}>{copy.nothingYet}</p>}
    </div>
  );
}

/** The home page: the health strip, the graph with its measurements, and the timeline below. */
export default function GraphPage(props: GraphPageProps) {
  const { state, metrics, recorded, measuresOpen, eventsOpen, settingsOpen } = props;
  const { onSeek, onExitReplay, onToggleEvents, onToggleSettings } = props;
  return (
    // "events-open" is read by the timeline's own rules in global.css.
    <div className={classNames(styles.page, eventsOpen && "events-open")}>
      <CrawlReport {...props} />
      <div className={classNames(styles.area, eventsOpen ? styles.covered : styles.roomy)}>
        <Plate {...props} />
        {settingsOpen && onToggleSettings && <LiveSettingsDrawer onClose={onToggleSettings} />}
        {measuresOpen && <MeasuresDrawer state={state} metrics={metrics} />}
      </div>
      <TimelineDock
        eventLog={state.eventLog}
        replayIndex={state._replayIndex}
        onSeek={onSeek}
        onExitReplay={onExitReplay}
        recorded={recorded}
        expanded={eventsOpen}
        onToggleExpanded={onToggleEvents}
      />
    </div>
  );
}
