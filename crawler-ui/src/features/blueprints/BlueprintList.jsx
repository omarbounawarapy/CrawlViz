import { getTheme } from "../../theme";
import { Button } from "../../shared/ui";

const theme = getTheme();
const { text } = theme.colors;

/** The saved blueprints, the open one marked, and the button for a new one. */
export default function BlueprintList({ templates, selected, failed, onOpen, onNew }) {
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <span id="bp-list-label" style={{ fontSize: 13, fontWeight: 600, color: text.primary }}>
          Saved blueprints
        </span>
        <Button onClick={onNew}>New blueprint</Button>
      </div>
      <ul aria-labelledby="bp-list-label" style={{ listStyle: "none", marginBottom: 28 }}>
        {templates.length === 0 && !failed && (
          <li
            style={{
              padding: "11px 0",
              fontSize: 14,
              color: text.muted,
              borderBottom: `1px solid ${theme.colors.rowBorder}`,
            }}
          >
            No blueprints yet. Create one to describe a crawl.
          </li>
        )}
        {templates.map((t) => (
          <li key={t} style={{ borderBottom: `1px solid ${theme.colors.rowBorder}` }}>
            <button
              type="button"
              aria-current={t === selected ? "true" : undefined}
              onClick={() => t !== selected && onOpen(t)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                width: "100%",
                minHeight: 40,
                padding: "0 2px",
                background: "transparent",
                border: "none",
                textAlign: "left",
                fontSize: 14,
                fontWeight: t === selected ? 600 : 400,
                color: text.primary,
              }}
            >
              <svg width="9" height="9" viewBox="0 0 9 9" aria-hidden="true" style={{ flexShrink: 0 }}>
                {t === selected ? (
                  <rect x="0.5" y="0.5" width="8" height="8" fill={text.primary} />
                ) : (
                  <rect x="0.5" y="0.5" width="8" height="8" fill="none" stroke={text.muted} />
                )}
              </svg>
              {t}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
