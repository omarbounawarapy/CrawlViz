import { formatCount } from "../../shared/lib";
import { getTheme } from "../../theme";
import { hasScore } from "../../utils/formatters";
import { Button } from "../../shared/ui";
import FieldValue from "./FieldValue";
import { censusOf, excerptOf, when } from "./storedRecord";

const theme = getTheme();
const { text, background, relevance } = theme.colors;

/** One extracted page: title, URL, excerpt, census and every field on demand. */
export default function Specimen({ row, fields, node, onOpenNode }) {
  const title = row.title || row.name || row.url || row.id;
  const excerpt = excerptOf(row);
  const census = censusOf(row, fields);
  const score = [row.llm_score, node?.llm_score].find(hasScore) ?? null;

  return (
    <article style={{ borderTop: `1px solid ${background.border}`, padding: "18px 0 6px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16 }}>
        <h2
          style={{
            fontFamily: theme.typography.fontDisplay,
            fontWeight: 600,
            fontSize: 21,
            lineHeight: 1.25,
            color: text.primary,
            textWrap: "balance",
          }}
        >
          {title}
        </h2>
        {score !== null && (
          <span
            className="num"
            title="The LLM's relevance score for this page"
            style={{ fontWeight: 600, fontSize: 18, color: relevance.mark, flexShrink: 0 }}
          >
            {formatCount(score)}
            <span style={{ fontSize: 12, fontWeight: 400, color: text.muted }}> / 100</span>
          </span>
        )}
      </div>

      {row.url && (
        <p style={{ marginTop: 4, fontFamily: theme.typography.fontMono, fontSize: 12, wordBreak: "break-all" }}>
          <a href={row.url} target="_blank" rel="noopener noreferrer" style={{ color: text.secondary }}>
            {row.url}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      )}

      {excerpt && (
        <p
          style={{
            marginTop: 10,
            fontSize: 15,
            lineHeight: 1.55,
            color: text.primary,
            maxWidth: "68ch",
            display: "-webkit-box",
            WebkitLineClamp: 3,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {excerpt}
        </p>
      )}

      <p style={{ marginTop: 10, fontSize: 13, color: text.muted }}>
        {[census, row.created_at && `Saved ${when(row.created_at)}`].filter(Boolean).join(" · ")}
      </p>

      <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "6px 0 12px" }}>
        {node && (
          <Button variant="outline" onClick={() => onOpenNode(node)} aria-label={`Open in graph: ${title}`}>
            Open in graph
          </Button>
        )}
      </div>

      {fields.length > 0 && (
        <details style={{ marginBottom: 14 }}>
          <summary
            className="disclosure"
            style={{
              cursor: "pointer",
              fontSize: 14,
              fontWeight: 600,
              color: text.primary,
              minHeight: 32,
              display: "flex",
              alignItems: "center",
            }}
          >
            {fields.length === 1 ? "1 field" : `All ${formatCount(fields.length)} fields`}
          </summary>
          <dl style={{ marginTop: 6 }}>
            {fields.map((f) => (
              <div
                key={f}
                style={{
                  display: "grid",
                  gridTemplateColumns: "150px minmax(0, 1fr)",
                  gap: "4px 20px",
                  padding: "12px 0",
                  borderTop: `1px solid ${theme.colors.rowBorder}`,
                }}
                className="spec-field"
              >
                <dt style={{ fontFamily: theme.typography.fontDisplay, fontSize: 15, color: text.secondary }}>
                  {f.replace(/_/g, " ")}
                </dt>
                <dd style={{ margin: 0, maxHeight: 360, overflowY: "auto" }}>
                  <FieldValue raw={row[f]} />
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </article>
  );
}
