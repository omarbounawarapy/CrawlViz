import { getTheme } from "../theme";
import { Hint } from "../features/common";
import { crawlStatusWords } from "../features/crawl-session";
import StopButton from "./StopButton";

const theme = getTheme();
const { shell } = theme;

function StatusMark({ status }) {
  // State is carried by shape and word, not colour alone.
  const size = 10;
  if (status === "RUNNING") {
    return (
      <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden="true" className="breathe">
        <circle cx="5" cy="5" r="4" fill={theme.colors.text.primary} />
      </svg>
    );
  }
  if (status === "STOPPED") {
    return (
      <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden="true">
        <rect x="1" y="1" width="8" height="8" fill={theme.colors.text.secondary} />
      </svg>
    );
  }
  if (status === "FAILED") {
    return (
      <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden="true">
        <path d="M1.5 1.5 8.5 8.5M8.5 1.5 1.5 8.5" stroke={theme.colors.accent.red} strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden="true">
      <circle cx="5" cy="5" r="3.5" fill="none" stroke={theme.colors.text.muted} strokeWidth="1.5" />
    </svg>
  );
}

/** The right end of the top rule: what the crawl and the live feed are doing, and the actions on them. */
export default function CrawlStatusBar({
  live,
  status,
  connectionStatus,
  stopReason,
  stoppedByUser,
  summary,
  errorCount,
  measuresOpen,
  onToggleMeasures,
  onShowErrors,
  onStop,
}) {
  const sample = connectionStatus === "SAMPLE";
  const recorded = connectionStatus === "RECORDED";
  const connected = connectionStatus === "CONNECTED";
  const statusWords = crawlStatusWords({ status, stop_reason: stopReason, stopped_by_user: stoppedByUser });
  return (
    <div
      className="shell-status"
      style={{ display: live ? "flex" : "none", alignItems: "center", gap: 18, minWidth: 0 }}
    >
      {summary && (
        <span
          className="num shell-detail shell-summary"
          style={{ fontSize: 13, color: shell.textPrimary, whiteSpace: "nowrap" }}
        >
          {summary}
        </span>
      )}
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          fontSize: 13,
          color: shell.textBright,
          fontWeight: 500,
        }}
      >
        <StatusMark status={status} />
        {sample ? "Sample playback" : statusWords.word}
        {status === "IDLE" && !sample && (
          <span style={{ color: shell.textMuted, fontWeight: 400 }}>· waiting for a crawl</span>
        )}
        {statusWords.reason && <span style={{ color: shell.textMuted, fontWeight: 400 }}>· {statusWords.reason}</span>}
      </span>
      <span className="shell-detail" style={{ fontSize: 12, color: shell.textMuted }}>
        <Hint
          text={
            recorded
              ? "This is a recorded run. Close it to follow the live crawl again."
              : connected || sample
                ? "The live feed of crawl updates (WebSocket) is open."
                : "No live feed of crawl updates. The graph and the run status stop updating. Settings pages still work."
          }
        >
          {recorded
            ? "Recorded run"
            : sample
              ? "Live feed: simulated"
              : connected
                ? "Live feed: connected"
                : connectionStatus === "CONNECTING"
                  ? "Live feed: connecting…"
                  : "Live feed: disconnected"}
        </Hint>
      </span>
      {errorCount > 0 && onShowErrors && (
        <button
          onClick={onShowErrors}
          style={{
            background: "none",
            border: "none",
            padding: 0,
            fontSize: 13,
            fontWeight: 600,
            color: theme.colors.accent.red,
            textDecoration: "underline",
          }}
        >
          {errorCount} {errorCount === 1 ? "error" : "errors"}
        </button>
      )}
      {status === "RUNNING" && onStop && <StopButton onStop={onStop} />}
      {onToggleMeasures && (
        <button
          onClick={onToggleMeasures}
          aria-pressed={measuresOpen}
          style={{
            minHeight: 30,
            padding: "0 12px",
            borderRadius: theme.radii.md,
            fontSize: 13,
            fontWeight: 500,
            background: measuresOpen ? shell.textBright : "transparent",
            color: measuresOpen ? shell.surface : shell.textBright,
            border: `1px solid ${shell.textBright}`,
          }}
        >
          Measurements
        </button>
      )}
    </div>
  );
}
