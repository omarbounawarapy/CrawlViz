import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";
import { shortId } from "../../utils/formatters";
import { MISSING, formatRelativeTime, formatScore } from "../../shared/lib";
import { subhead, linkBtnStyle } from "./inspectorStyles";
import { ChildList } from "./ChildList";
import Row from "./Row";
import StateBadge from "./StateBadge";

const theme = getTheme();
const S = createComponentStyles(theme);
// The backend sends times in Unix seconds.
const MS_PER_SECOND = 1000;

/** What the page is, where it came from and what it led to. */
export default function OverviewTab({ node, children, onSelectNode }) {
  return (
    <div>
      <dl style={{ margin: 0 }}>
        <div style={{ marginBottom: 14 }}>
          <dt style={S.breakdownLabel}>URL</dt>
          <dd style={{ ...S.inspectorUrl, margin: 0 }}>{node.url}</dd>
        </div>
        <Row label="State" value={<StateBadge state={node.state} />} />
        <Row label="Depth" value={node.depth} />
        <Row label="Queue priority" value={formatScore("priority", node.priority)} />
        <Row label="LLM score" value={formatScore("llm", node.llm_score)} />
        <Row
          label="Parent"
          value={
            node.parent_id ? (
              <button
                type="button"
                onClick={() => onSelectNode(node.parent_id)}
                style={linkBtnStyle}
                aria-label={`Parent page ${shortId(node.parent_id, 12)}, select it`}
              >
                {shortId(node.parent_id, 12)}
              </button>
            ) : (
              "None (seed page)"
            )
          }
        />
        <Row
          label="Discovered"
          value={node.created_at ? formatRelativeTime(node.created_at * MS_PER_SECOND) : MISSING}
        />
        <Row
          label="Links found"
          value={
            node.links_accepted != null ? `${node.links_accepted} accepted / ${node.links_rejected ?? 0} rejected` : "—"
          }
        />
        <Row label="Items stored" value={node.items_accepted ?? "—"} />
      </dl>

      <h3 style={{ ...subhead, marginTop: 16 }}>Children ({children.length})</h3>
      {children.length === 0 ? (
        <div style={{ fontSize: theme.typography.size.xxs, color: theme.colors.text.muted }}>
          {node.state === "EXPANDED" ? "Expanded with no surviving children." : "Not expanded yet."}
        </div>
      ) : (
        <ChildList pages={children} onSelect={onSelectNode} />
      )}
    </div>
  );
}
