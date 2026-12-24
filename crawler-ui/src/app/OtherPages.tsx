import type { CrawlFigures, CrawlPage, CrawlState } from "../features/crawl-session";
import type { RunSummary } from "../features/runs";
import { BenchmarkPage, BlueprintManager, ConfigPage, DataExplorer, RunPage, RunsPage } from "./pages";
import type { SectionId } from "./sections";

export interface OtherPagesProps {
  section: SectionId | null;
  goTo: (section: SectionId) => void;
  state: CrawlState;
  metrics: CrawlFigures;
  /** The state is that of the live crawl, not of the sample or a recording. */
  live: boolean;
  /** The recorded run the Run page starts again with changes, or null for a blueprint file. */
  repeatedRun: RunSummary | null;
  onRepeatDropped: () => void;
  onStarted: () => void;
  onUserStopped: () => void;
  onOpenRun: (run: RunSummary) => Promise<void>;
  onRerunStarted: () => void;
  onEditRun: (run: RunSummary) => void;
  onOpenPage: (page: Pick<CrawlPage, "node_id">) => void;
}

/** Every page but the graph. */
export default function OtherPages(props: OtherPagesProps) {
  const { section, goTo, state, metrics } = props;
  switch (section) {
    case "run":
      return (
        <RunPage
          onNavigate={goTo}
          state={props.live ? state : null}
          metrics={metrics}
          onStarted={props.onStarted}
          onUserStopped={props.onUserStopped}
          repeat={props.repeatedRun}
          onRepeatDropped={props.onRepeatDropped}
        />
      );
    case "runs":
      return <RunsPage onOpen={props.onOpenRun} onStarted={props.onRerunStarted} onEdit={props.onEditRun} />;
    case "blueprints":
      return <BlueprintManager onNavigate={goTo} />;
    case "data":
      return <DataExplorer graphNodes={state.nodes} onOpenNode={props.onOpenPage} />;
    case "config":
      return <ConfigPage />;
    case "benchmark":
      return <BenchmarkPage />;
    default:
      return null;
  }
}
