import { GraphView } from "../features/graph";
import { HealthStrip } from "../features/health";
import { LiveSettingsDrawer } from "../features/live-settings";
import { RunSummaryCard } from "../features/run-summary";
import { Button } from "../shared/ui";
import { TimelinePage as TimelineDock } from "../features/timeline";
import { getTheme } from "../theme";
import { pathOf } from "../utils/formatters";
import EmptyCanvas from "./EmptyCanvas";
import MeasuresDrawer from "./MeasuresDrawer";

const theme = getTheme();

/** The home page: the health strip, the graph with its measurements, and the timeline below. */
export default function GraphPage({
  state,
  metrics,
  mode,
  recorded,
  selectedNode,
  measuresOpen,
  eventsOpen,
  onSelectNode,
  onShowSkipped,
  onClearSelection,
  onSeek,
  onExitReplay,
  onToggleEvents,
  onRun,
  onDemo,
  settingsOpen,
  onToggleSettings,
}) {
  const replayIndex = state._replayIndex ?? null;
  return (
    <div
      className={eventsOpen ? "graph-page events-open" : "graph-page"}
      style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}
    >
      <HealthStrip
        subsystems={state.subsystems}
        running={state.status === "RUNNING"}
        mode={mode}
        action={
          onToggleSettings && (
            <Button aria-expanded={settingsOpen} onClick={onToggleSettings}>
              Change settings
            </Button>
          )
        }
      />
      {(state.status === "STOPPED" || state.status === "FAILED") && state.nodes.size > 0 && (
        <RunSummaryCard state={state} metrics={metrics} onSelectPage={onSelectNode} />
      )}
      <div className="graph-area" style={{ flex: 1, minHeight: 0, display: "flex" }}>
        <div style={{ flex: 1, minWidth: 0, position: "relative", overflow: "hidden" }}>
          {/* Selecting a page opens its annotation beside the plate; say so, focus stays on the page. */}
          <p role="status" className="sr-only">
            {selectedNode ? `Annotation shown for ${pathOf(selectedNode.url) || selectedNode.url}.` : ""}
          </p>
          <GraphView
            nodes={state.nodes}
            edges={state.edges}
            candidates={state.candidates}
            replayIndex={replayIndex}
            onNodeClick={onSelectNode}
            onSkippedClick={onShowSkipped}
            onBackgroundClick={onClearSelection}
            selectedNodeId={selectedNode?.node_id ?? null}
            heading={state.nodes.size > 0 ? "Crawl graph" : undefined}
            annotationId="inspector"
          />
          {state.nodes.size === 0 && replayIndex == null && <EmptyCanvas onRun={onRun} onDemo={onDemo} />}
          {state.nodes.size === 0 && replayIndex != null && (
            <p
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
                fontFamily: theme.typography.fontDisplay,
                fontSize: 17,
                color: theme.colors.text.secondary,
                margin: 0,
              }}
            >
              Nothing found yet at this point. Drag the scrubber forward.
            </p>
          )}
        </div>

        {settingsOpen && <LiveSettingsDrawer onClose={onToggleSettings} />}
        {measuresOpen && <MeasuresDrawer state={state} metrics={metrics} />}
      </div>

      <TimelineDock
        eventLog={state.eventLog}
        replayIndex={replayIndex}
        onSeek={onSeek}
        onExitReplay={onExitReplay}
        recorded={recorded}
        expanded={eventsOpen}
        onToggleExpanded={onToggleEvents}
      />
    </div>
  );
}
