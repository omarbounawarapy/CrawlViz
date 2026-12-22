import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";
import { formatDuration } from "../../shared/lib";
import { StageFailure } from "../../shared/ui";
import { subhead } from "./inspectorStyles";

const theme = getTheme();
const S = createComponentStyles(theme);

export default function ActivityTab({ history, errors }) {
  return (
    <div>
      {errors.length > 0 && (
        <>
          <h3 style={{ ...subhead, color: theme.colors.accent.red }}>Errors ({errors.length})</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
            {errors.map((e, i) => (
              <div
                key={i}
                style={{
                  background: "color-mix(in srgb, var(--color-plum-error) 6%, transparent)",
                  border: `1px solid color-mix(in srgb, var(--color-plum-error) 30%, transparent)`,
                  borderRadius: theme.radii.md,
                  padding: 8,
                }}
              >
                <StageFailure failure={e} />
              </div>
            ))}
          </div>
        </>
      )}

      <h3 style={subhead}>Pipeline history</h3>
      {history.length === 0 ? (
        <div style={{ fontSize: theme.typography.size.xxs, color: theme.colors.text.muted }}>
          No pipeline-stage events recorded for this node in the current event log
          {/* i.e. it may have existed before this session's log started, e.g. after a reconnect */}.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {history.map((h, i) => (
            <div key={i} style={{ ...S.nodeDetailRow, borderBottom: `1px solid ${theme.colors.rowBorder}` }}>
              <div style={{ ...S.nodeDetailKey, minWidth: 90 }}>{h.stage}</div>
              <div
                style={{
                  ...S.nodeDetailVal,
                  maxWidth: "none",
                  flex: 1,
                  color: h.phase === "failed" ? theme.colors.accent.red : theme.colors.text.secondary,
                }}
              >
                {h.phase}
                {h.detail ? `: ${h.detail}` : ""}
              </div>
              <div style={{ fontSize: theme.typography.size.xxs, color: theme.colors.text.muted, flexShrink: 0 }}>
                {formatDuration(h.duration_ms)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
