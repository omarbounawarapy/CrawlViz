import { useMemo, useState, useCallback } from "react";
import { formatCount, formatTimestamp } from "../../shared/lib";
import { getTheme } from "../../theme";
import Scrubber from "./Scrubber";
import TransportButton from "./TransportButton";
import EventList from "./EventList";
import usePlayback from "./usePlayback";

const theme = getTheme();

/**
 * TimelineDock -- the measurement record, docked under the graph.
 *
 * Collapsed it is one row: replay state, the scrubber, and an Events toggle.
 * Dragging the scrubber replays the whole app state to that event; the graph
 * above and the annotation panel beside it follow. Expanded, it lists the
 * events behind the scrubber.
 */
export default function TimelineDock({
  eventLog,
  replayIndex,
  onSeek,
  onExitReplay,
  expanded,
  onToggleExpanded,
  recorded = false, // a finished recording: its last event is the end, not "live"
}) {
  const isReplaying = replayIndex !== null && replayIndex !== undefined;

  // PIPELINE_EVENT dominates the raw log several-to-one; the Measurements
  // drawer is the better place for it, so it starts hidden.
  const [hidden, setHidden] = useState(() => new Set(["PIPELINE_EVENT"]));
  const toggle = (t) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });

  const last = Math.max(eventLog.length - 1, 0);
  const position = replayIndex ?? last;

  // What the record says at each point: how many pages had been found by then.
  const pagesAt = useMemo(() => {
    const out = new Array(eventLog.length);
    let n = 0;
    for (let i = 0; i < eventLog.length; i++) {
      const ev = eventLog[i];
      if (ev.type === "NODE_ADDED") n += 1;
      else if (ev.type === "SNAPSHOT_FULL") n = ev.nodes?.length ?? n;
      out[i] = n;
    }
    return out;
  }, [eventLog]);

  const types = useMemo(() => eventLog.map((ev) => ev.type), [eventLog]);

  const describe = useCallback(
    (i) => {
      const ev = eventLog[i];
      const clock = ev?._receivedAt ? formatTimestamp(ev._receivedAt).slice(0, 8) : "";
      const pages = pagesAt[i] ?? 0;
      return {
        title: `Event ${formatCount(i + 1)} of ${formatCount(eventLog.length)}`,
        detail: `${clock}${clock ? " · " : ""}${formatCount(pages)} ${pages === 1 ? "page" : "pages"}`,
        spoken: `Event ${i + 1} of ${eventLog.length}, ${pages} pages found${clock ? `, at ${clock}` : ""}`,
      };
    },
    [eventLog, pagesAt],
  );

  const { playing, speed, nextSpeed, pause, togglePlay, stepBy, goLive, goToStart } = usePlayback({
    position,
    last,
    isReplaying,
    onSeek,
    onExitReplay,
  });
  const none = eventLog.length === 0;

  return (
    <section
      aria-label="Timeline"
      className="timeline-dock"
      style={{
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        background: theme.colors.background.panel,
        borderTop: `1px solid ${theme.colors.background.border}`,
      }}
    >
      <div className="tl-bar" style={{ display: "flex", alignItems: "center", gap: 20, height: 56, padding: "0 20px" }}>
        <div className="tl-mode" style={{ width: 120, flexShrink: 0, display: "flex", alignItems: "center", gap: 10 }}>
          {isReplaying ? (
            <button
              type="button"
              onClick={onExitReplay}
              style={{
                minHeight: 30,
                padding: "0 12px",
                fontSize: 13,
                fontWeight: 600,
                borderRadius: theme.radii.md,
                background: theme.colors.text.primary,
                color: theme.colors.background.panel,
                border: "none",
              }}
            >
              Return to live
            </button>
          ) : (
            <span style={{ fontSize: 13, fontWeight: 600, color: theme.colors.text.primary }}>
              {recorded ? "End" : "Live"}
            </span>
          )}
        </div>

        <div className="tl-transport" style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
          <TransportButton label="Go to the first event" icon="start" disabled={none} onClick={goToStart} />
          <TransportButton
            label="Previous event"
            icon="back"
            disabled={none || position <= 0}
            onClick={() => stepBy(-1)}
          />
          <TransportButton
            label={playing ? "Pause replay" : "Play replay"}
            icon={playing ? "pause" : "play"}
            disabled={none}
            pressed={playing}
            onClick={togglePlay}
          />
          <TransportButton
            label="Next event"
            icon="forward"
            disabled={none || position >= last}
            onClick={() => stepBy(1)}
          />
          <TransportButton
            label={recorded ? "Go to the end" : "Return to live"}
            icon="live"
            disabled={none || !isReplaying}
            onClick={goLive}
          />
          <button
            type="button"
            onClick={nextSpeed}
            disabled={none}
            aria-label={`Playback speed ${speed} times, press to change`}
            title="Playback speed"
            className="num"
            style={{
              minHeight: 30,
              minWidth: 38,
              padding: "0 6px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: theme.radii.md,
              background: "transparent",
              color: theme.colors.text.primary,
              border: `1px solid ${theme.colors.control}`,
            }}
          >
            {speed}×
          </button>
        </div>

        <div className="tl-scrub" style={{ flex: 1, minWidth: 0 }}>
          <Scrubber
            total={eventLog.length}
            position={position}
            types={types}
            describe={describe}
            disabled={none}
            onSeek={onSeek}
            onLive={goLive}
            onUserSeek={pause}
          />
        </div>

        {/* A live count would read out every step of a replay; it stays quiet while playing. */}
        <output
          aria-live={playing ? "off" : "polite"}
          className="num tl-count"
          style={{ width: 170, textAlign: "right", fontSize: 13, color: theme.colors.text.secondary, flexShrink: 0 }}
        >
          {eventLog.length === 0 ? "No events yet" : `Event ${position + 1} of ${eventLog.length}`}
        </output>

        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          aria-controls="timeline-events"
          style={{
            minHeight: 30,
            padding: "0 12px",
            fontSize: 13,
            fontWeight: 500,
            borderRadius: theme.radii.md,
            background: "transparent",
            color: theme.colors.text.primary,
            border: `1px solid ${theme.colors.text.primary}`,
          }}
        >
          {expanded ? "Hide events" : "Show events"}
        </button>
      </div>

      {expanded && (
        <EventList
          eventLog={eventLog}
          replayIndex={replayIndex}
          isReplaying={isReplaying}
          hidden={hidden}
          onToggleType={toggle}
          onSeek={onSeek}
        />
      )}
    </section>
  );
}
