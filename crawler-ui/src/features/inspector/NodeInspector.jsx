import { useMemo } from "react";
import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";
import { hostnameOf, pathOf } from "../../utils/formatters";
import { formatScore } from "../../shared/lib";
import { TabPanel, Tabs } from "../../shared/ui";
import OverviewTab from "./OverviewTab";
import ScoringTab from "./ScoringTab";
import ActivityTab from "./ActivityTab";
import { WhyTab } from "./WhyTab";
import { SkippedTab } from "./SkippedTab";

const theme = getTheme();
const S = createComponentStyles(theme);

// One plain sentence answering "why did the crawler go here?" from whatever
// the cascade recorded for this node.
function whySentence(node, detail) {
  if (!node.parent_id) return "Seed page: the crawl starts here, without scoring.";
  if (!detail) return "No scoring was recorded for this page.";
  const nlp = typeof detail.nlp_score === "number" ? `NLP score ${formatScore("nlp", detail.nlp_score)} of 100` : null;
  if (detail.llm_score == null) {
    return `Followed on NLP alone${nlp ? ` (${nlp})` : ""}; the LLM was not asked.`;
  }
  return `The LLM rated this link ${formatScore("llm", detail.llm_score)} of 100${nlp ? `, after ${nlp}` : ""}.`;
}

/**
 * Docked Node Inspector. Persists across sections (not just Graph) so
 * selecting a node in one view keeps it visible while browsing another.
 */
export default function NodeInspector({
  node,
  detail,
  allNodes,
  errors,
  eventLog,
  source,
  running,
  tab,
  onTabChange,
  onSelectNode,
  onClose,
}) {
  const children = useMemo(() => {
    if (!node) return [];
    const out = [];
    for (const n of allNodes.values()) {
      if (n.parent_id === node.node_id) out.push(n);
    }
    return out;
  }, [node, allNodes]);

  const history = useMemo(() => {
    if (!node) return [];
    return eventLog
      .filter((e) => e.type === "PIPELINE_EVENT" && e.node_id === node.node_id)
      .map((e) => ({ stage: e.stage, phase: e.phase, duration_ms: e.duration_ms, detail: e.detail }));
  }, [node, eventLog]);

  const nodeErrors = useMemo(() => {
    if (!node) return [];
    return errors.filter((e) => e.node_id === node.node_id);
  }, [node, errors]);

  if (!node) return null;

  return (
    <aside
      id="inspector"
      tabIndex={-1}
      aria-labelledby="inspector-title"
      className="inspector-dock focus-box"
      style={S.inspectorDock}
    >
      <div style={S.inspectorHeader}>
        <div style={{ minWidth: 0 }}>
          <h2
            id="inspector-title"
            style={{
              fontSize: theme.typography.size.xs,
              fontFamily: theme.typography.fontDisplay,
              fontWeight: 600,
              color: theme.colors.text.primary,
              margin: 0,
            }}
          >
            <span className="sr-only">Annotation:</span> {pathOf(node.url) || hostnameOf(node.url)}
          </h2>
          {hostnameOf(node.url) && hostnameOf(node.url) !== (pathOf(node.url) || hostnameOf(node.url)) && (
            <div
              style={{
                fontSize: theme.typography.size.xxs,
                color: theme.colors.text.muted,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                maxWidth: "260px",
              }}
            >
              {hostnameOf(node.url)}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{ ...S.nodeDetailCloseBtn, minWidth: 24, minHeight: 24 }}
          aria-label="Close annotation panel"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <p
        style={{
          margin: 0,
          padding: "12px 16px",
          fontFamily: theme.typography.fontDisplay,
          fontSize: 15,
          lineHeight: 1.45,
          color: theme.colors.text.primary,
          borderBottom: `1px solid ${theme.colors.background.border}`,
        }}
      >
        {whySentence(node, detail)}
      </p>

      <div style={{ ...S.tabRow, padding: `0 ${theme.spacing.lg}` }}>
        <Tabs
          id="inspector"
          label="Annotation views"
          value={tab}
          onChange={onTabChange}
          options={[
            ["overview", "Overview"],
            ["why", "Why"],
            ["skipped", "Skipped"],
            ["scoring", "Scoring"],
            ["activity", `Activity${nodeErrors.length > 0 ? ` (${nodeErrors.length})` : ""}`],
          ]}
        />
      </div>

      <div style={S.panelScroll}>
        <TabPanel tabsId="inspector" value={tab}>
          {tab === "overview" && <OverviewTab node={node} children={children} onSelectNode={onSelectNode} />}
          {tab === "why" && <WhyTab page={node} source={source} />}
          {tab === "skipped" && (
            <SkippedTab page={node} source={source} revision={`${node.state} ${running ? "running" : "ended"}`} />
          )}
          {tab === "scoring" && <ScoringTab detail={detail} />}
          {tab === "activity" && <ActivityTab history={history} errors={nodeErrors} />}
        </TabPanel>
      </div>
    </aside>
  );
}
