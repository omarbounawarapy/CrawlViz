import { getTheme } from "../theme";

const theme = getTheme();

/** The graph page before any crawl: what the app does and the two ways to start. */
export default function EmptyCanvas({ onRun, onDemo }) {
  const btn = {
    minHeight: 36,
    padding: "0 16px",
    borderRadius: theme.radii.md,
    fontSize: 14,
    fontWeight: 600,
    border: `1px solid ${theme.colors.text.primary}`,
  };
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
        pointerEvents: "none",
      }}
    >
      <div style={{ maxWidth: 520, pointerEvents: "auto" }}>
        <h1
          style={{
            fontFamily: theme.typography.fontDisplay,
            fontWeight: 600,
            fontSize: 34,
            lineHeight: 1.15,
            color: theme.colors.text.primary,
            textWrap: "balance",
            marginBottom: 14,
          }}
        >
          No crawl to show yet.
        </h1>
        <p
          style={{
            fontSize: 15,
            lineHeight: 1.55,
            color: theme.colors.text.secondary,
            marginBottom: 22,
            maxWidth: "60ch",
          }}
        >
          CrawlViz scores every link before it fetches it. Start a crawl to watch the graph grow, then select a page to
          read why the crawler followed it. Red rings mark the links it judged most promising.
        </p>
        <div style={{ display: "flex", gap: 12 }}>
          <button
            type="button"
            onClick={onRun}
            style={{ ...btn, background: theme.colors.text.primary, color: theme.colors.background.panel }}
          >
            Start a crawl
          </button>
          <button
            type="button"
            onClick={onDemo}
            style={{ ...btn, background: "transparent", color: theme.colors.text.primary }}
          >
            Load a synthetic sample
          </button>
        </div>
      </div>
    </div>
  );
}
