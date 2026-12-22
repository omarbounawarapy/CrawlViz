import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";
import { hasScore, hostnameOf, pathOf, shortId } from "../../utils/formatters";
import { MISSING, formatDecimal } from "../../shared/lib";
import { subhead, linkBtnStyle } from "./inspectorStyles";
import Row from "./Row";
import StateBadge from "./StateBadge";

const theme = getTheme();
const S = createComponentStyles(theme);

function relativeAge(createdAt) {
  if (!createdAt) return "—";
  const seconds = Date.now() / 1000 - createdAt;
  if (seconds < 60) return `${Math.round(seconds)}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  return `${Math.round(seconds / 3600)}h ago`;
}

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
        <Row
          label="Queue priority"
          value={typeof node.priority === "number" ? formatDecimal(node.priority, 3) : MISSING}
        />
        <Row label="LLM score (0–100)" value={hasScore(node.llm_score) ? node.llm_score : "—"} />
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
        <Row label="Discovered" value={relativeAge(node.created_at)} />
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
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "flex",
            flexDirection: "column",
            gap: 3,
            maxHeight: 180,
            overflowY: "auto",
          }}
        >
          {children.map((c) => (
            <li key={c.node_id}>
              <button
                type="button"
                onClick={() => onSelectNode(c.node_id)}
                style={{ ...linkBtnStyle, textAlign: "left", display: "flex", justifyContent: "space-between", gap: 8 }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {pathOf(c.url) || hostnameOf(c.url)}
                </span>
                <StateBadge state={c.state} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
