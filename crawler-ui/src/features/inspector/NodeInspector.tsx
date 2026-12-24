import { useMemo } from "react";
import type { ErrorRecord, NodeDetailRecord, PipelineEventMsg } from "../../../../docs/crawl_messages";
import { formatCount } from "../../shared/lib";
import { classNames, TabPanel, Tabs } from "../../shared/ui";
import { hostnameOf, pathOf } from "../../utils/formatters";
import type { CrawlPage, CrawlState, LoggedEvent } from "../crawl-session";
import ActivityTab from "./ActivityTab";
import styles from "./NodeInspector.module.css";
import OverviewTab from "./OverviewTab";
import { panelMessages as copy, whyFollowed } from "./panelMessages";
import type { CrawlSource } from "./pageRecord";
import ScoringTab from "./ScoringTab";
import { SkippedTab } from "./SkippedTab";
import { WhyTab } from "./WhyTab";

const TABS_ID = "inspector";

export type InspectorTab = keyof typeof copy.tabs;

export interface NodeInspectorProps {
  node: CrawlPage;
  /** Its scoring; missing for a seed page. */
  detail: NodeDetailRecord | undefined;
  allNodes: CrawlState["nodes"];
  errors: readonly ErrorRecord[];
  eventLog: readonly LoggedEvent[];
  source: CrawlSource;
  running: boolean;
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  onSelectNode: (pageId: string) => void;
  onClose: () => void;
}

function Header({ url, onClose }: { url: string; onClose: () => void }) {
  const host = hostnameOf(url);
  const path = pathOf(url) || host;
  return (
    <div className={styles.header}>
      <div className={styles.names}>
        <h2 id="inspector-title" className={styles.title}>
          <span className="sr-only">{copy.annotation}</span> {path}
        </h2>
        {host !== path && <p className={styles.host}>{host}</p>}
      </div>
      <button type="button" onClick={onClose} className={styles.close} aria-label={copy.close}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

/** The pages found on the page, its pipeline events and its failures. */
function usePageRecords({ node, allNodes, errors, eventLog }: NodeInspectorProps) {
  const pageId = node.node_id;
  const found = useMemo(() => [...allNodes.values()].filter((page) => page.parent_id === pageId), [allNodes, pageId]);
  const history = useMemo(
    () =>
      eventLog.filter(
        (event): event is LoggedEvent & PipelineEventMsg => event.type === "PIPELINE_EVENT" && event.node_id === pageId,
      ),
    [eventLog, pageId],
  );
  const failures = useMemo(() => errors.filter((error) => error.node_id === pageId), [errors, pageId]);
  return { found, history, failures };
}

/** The panel beside the graph that explains the selected page: what it is, and why the crawl went there. */
export default function NodeInspector(props: NodeInspectorProps) {
  const { node, detail, allNodes, source, running, tab, onTabChange, onSelectNode, onClose } = props;
  const { found, history, failures } = usePageRecords(props);
  const names = {
    ...copy.tabs,
    activity: failures.length > 0 ? copy.activityWithErrors(formatCount(failures.length)) : copy.tabs.activity,
  };
  const views = {
    overview: () => <OverviewTab page={node} pages={allNodes} found={found} onSelectPage={onSelectNode} />,
    why: () => <WhyTab page={node} source={source} />,
    skipped: () => (
      <SkippedTab page={node} source={source} revision={`${node.state} ${running ? "running" : "ended"}`} />
    ),
    scoring: () => <ScoringTab detail={detail} />,
    activity: () => <ActivityTab history={history} errors={failures} />,
  };

  return (
    <aside
      id="inspector"
      tabIndex={-1}
      aria-labelledby="inspector-title"
      className={classNames("focus-box", styles.dock)}
    >
      <Header url={node.url} onClose={onClose} />
      <p className={styles.reason}>{whyFollowed(node.parent_id, detail)}</p>
      <div className={styles.tabs}>
        <Tabs
          id={TABS_ID}
          label={copy.views}
          value={tab}
          onChange={onTabChange}
          options={[
            ["overview", names.overview],
            ["why", names.why],
            ["skipped", names.skipped],
            ["scoring", names.scoring],
            ["activity", names.activity],
          ]}
        />
      </div>
      <div className={styles.view}>
        <TabPanel tabsId={TABS_ID} value={tab}>
          {views[tab]()}
        </TabPanel>
      </div>
    </aside>
  );
}
