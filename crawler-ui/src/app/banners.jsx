/** The strips under the top rule. */
import { getTheme } from "../theme";

const theme = getTheme();

export function BackendDownBanner() {
  return (
    <div
      role="alert"
      style={{
        padding: "8px 16px",
        fontSize: 13,
        background: theme.colors.background.panel,
        color: theme.colors.text.primary,
        borderBottom: `1px solid ${theme.colors.accent.red}`,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 12,
        flexWrap: "wrap",
      }}
    >
      <span>
        The backend is not answering. Pages that load data will show errors until it is back; start it with{" "}
        <code>uv run crawlviz-api</code> from the repository root.
      </span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{
          minHeight: 26,
          padding: "0 10px",
          fontSize: 12,
          fontWeight: 600,
          borderRadius: theme.radii.md,
          background: "transparent",
          color: theme.colors.text.primary,
          border: `1px solid ${theme.colors.text.primary}`,
        }}
      >
        Retry
      </button>
    </div>
  );
}

export function SampleBanner() {
  return (
    <div
      role="status"
      style={{
        flexShrink: 0,
        padding: "8px 20px",
        fontSize: 13,
        fontWeight: 500,
        background: theme.colors.background.panel,
        color: theme.colors.text.primary,
        borderBottom: `1px solid ${theme.colors.background.border}`,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
      }}
    >
      <span>Synthetic sample: generated in the browser, not a real crawl.</span>
      <a href={window.location.pathname} style={{ color: theme.colors.text.primary, fontWeight: 600 }}>
        Leave sample
      </a>
    </div>
  );
}
