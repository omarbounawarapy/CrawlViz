import { useFocusableWhenScrolling } from "../features/common";
import { OverviewPage } from "../features/overview";
import { PipelineMonitor } from "../features/pipeline";
import { getTheme } from "../theme";

const { colors } = getTheme();

/** The panel beside the graph: what the crawl is doing, then each pipeline stage. Focusable while it scrolls. */
export default function MeasuresDrawer({ state, metrics }) {
  const ref = useFocusableWhenScrolling();
  return (
    <aside
      ref={ref}
      aria-label="Measurements"
      className="measures-drawer focus-box"
      style={{
        width: 460,
        flexShrink: 0,
        overflowY: "auto",
        background: colors.background.panel,
        borderLeft: `1px solid ${colors.background.border}`,
      }}
    >
      <OverviewPage state={state} metrics={metrics} />
      <div style={{ borderTop: `1px solid ${colors.background.border}` }}>
        <PipelineMonitor pipelineStats={state.pipelineStats} eventLog={state.eventLog} errors={state.errors} />
      </div>
    </aside>
  );
}
