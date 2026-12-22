import { useRef, useEffect, useMemo } from "react";
import { TYPE_BADGE } from "../crawl-session";
import { eventSummary } from "../../utils/formatters";
import { formatTimestamp } from "../../shared/lib";
import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";
import { EmptyState } from "../common";

const theme = getTheme();
const styles = createComponentStyles(theme);

const FILTERABLE_TYPES = Object.keys(TYPE_BADGE).filter((t) => !t.startsWith("__"));

/** The events behind the scrubber, filtered by type; it follows the newest one unless replaying. */
export default function EventList({ eventLog, replayIndex, isReplaying, hidden, onToggleType, onSeek }) {
  const listRef = useRef(null);
  const visibleIndices = useMemo(
    () => eventLog.map((_, i) => i).filter((i) => !hidden.has(eventLog[i].type)),
    [eventLog, hidden],
  );

  useEffect(() => {
    if (!isReplaying && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [eventLog.length, isReplaying]);

  return (
    <div
      id="timeline-events"
      style={{
        borderTop: `1px solid ${theme.colors.background.border}`,
        display: "flex",
        flexDirection: "column",
        height: "min(260px, 32vh)",
      }}
    >
      <div
        role="group"
        aria-label="Event types shown"
        style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          padding: "8px 20px",
          borderBottom: `1px solid ${theme.colors.background.border}`,
        }}
      >
        {FILTERABLE_TYPES.map((t) => {
          const badge = TYPE_BADGE[t];
          const active = !hidden.has(t);
          return (
            <button
              key={t}
              type="button"
              onClick={() => onToggleType(t)}
              aria-pressed={active}
              style={{
                fontSize: 12,
                padding: "2px 8px",
                borderRadius: theme.radii.sm,
                fontWeight: 500,
                border: `1px solid ${active ? theme.colors.text.primary : theme.colors.control}`,
                background: active ? badge.bg : "transparent",
                color: active ? badge.fg : theme.colors.text.muted,
                textDecoration: active ? "none" : "line-through",
              }}
            >
              {badge.label}
            </button>
          );
        })}
      </div>

      <div ref={listRef} style={{ ...styles.timelineList, flex: 1 }}>
        {/* Each event is a button: pressing it replays the crawl up to that event. */}
        <ol aria-label="Events" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {visibleIndices.map((i) => {
            const ev = eventLog[i];
            const badge = TYPE_BADGE[ev.type] || {
              bg: theme.colors.background.border,
              fg: theme.colors.text.secondary,
              label: "?",
            };
            const isCurrent = isReplaying && i === replayIndex;
            const isPast = isReplaying && i < replayIndex;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => onSeek(i)}
                  aria-current={isCurrent ? "step" : undefined}
                  className="focus-box"
                  style={{
                    ...styles.timelineEntry(isCurrent),
                    width: "100%",
                    border: "none",
                    textAlign: "left",
                    font: "inherit",
                    color: "inherit",
                  }}
                >
                  <span style={styles.timelineTs}>{formatTimestamp(ev._receivedAt)}</span>
                  <span style={styles.timelineBadge(badge)}>{badge.label}</span>
                  <span style={styles.timelineSummary(isPast, isReplaying)}>{eventSummary(ev)}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {visibleIndices.length === 0 && <EmptyState>No events match the current filter.</EmptyState>}
      </div>
    </div>
  );
}
