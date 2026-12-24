import { useMemo } from "react";

import { formatTimestamp } from "../../shared/lib";
import { classNames, LongList } from "../../shared/ui";
import { eventSummary } from "../../utils/formatters";
import { EmptyState } from "../common";
import { TYPE_BADGE } from "../crawl-session";
import styles from "./EventList.module.css";

interface Badge {
  bg: string;
  fg: string;
  label: string;
}

/** An event of the log. Its other fields depend on the type; `eventSummary` reads them. */
export interface LoggedEvent {
  type: string;
  _receivedAt: number;
}

const BADGES: Readonly<Record<string, Badge>> = TYPE_BADGE;
const UNKNOWN_BADGE: Badge = { bg: "var(--color-rule)", fg: "var(--color-ink-2)", label: "?" };
const FILTERABLE_TYPES = Object.entries(BADGES).filter(([type]) => !type.startsWith("__"));
const ROW_HEIGHT_REM = 1.75;

export interface EventListProps {
  eventLog: readonly LoggedEvent[];
  /** The event the replay stands at; null while the newest is shown. */
  replayIndex: number | null;
  /** The types left out. */
  hidden: ReadonlySet<string>;
  onToggleType: (type: string) => void;
  onSeek: (index: number) => void;
}

/** The last row that is not after the event the replay stands at. */
function rowOf(replayIndex: number, rows: readonly number[]): number {
  const after = rows.findIndex((index) => index > replayIndex);
  return Math.max((after === -1 ? rows.length : after) - 1, 0);
}

/** The events behind the scrubber, filtered by type; it follows the replay, or else the newest one. */
export default function EventList({ eventLog, replayIndex, hidden, onToggleType, onSeek }: EventListProps) {
  const rows = useMemo(
    () => eventLog.flatMap((event, index) => (hidden.has(event.type) ? [] : [index])),
    [eventLog, hidden],
  );
  const shownRow = replayIndex === null ? rows.length - 1 : rowOf(replayIndex, rows);
  return (
    <div id="timeline-events" className={styles.panel}>
      <div role="group" aria-label="Event types shown" className={styles.types}>
        {FILTERABLE_TYPES.map(([type, badge]) => (
          <button
            key={type}
            type="button"
            aria-pressed={!hidden.has(type)}
            className={styles.type}
            style={hidden.has(type) ? undefined : { background: badge.bg, color: badge.fg }}
            onClick={() => {
              onToggleType(type);
            }}
          >
            {badge.label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState>No events match the current filter.</EmptyState>
      ) : (
        <LongList
          label="Events"
          count={rows.length}
          rowHeightRem={ROW_HEIGHT_REM}
          rowKey={(row) => rows[row] ?? row}
          shownRow={shownRow}
          className={styles.events}
        >
          {(row) => {
            const index = rows[row];
            const event = index === undefined ? undefined : eventLog[index];
            if (index === undefined || !event) return null;
            return <EventRow event={event} index={index} replayIndex={replayIndex} onSeek={onSeek} />;
          }}
        </LongList>
      )}
    </div>
  );
}

interface EventRowProps extends Pick<EventListProps, "replayIndex" | "onSeek"> {
  event: LoggedEvent;
  index: number;
}

/** One event as a button: pressing it replays the crawl up to there. */
function EventRow({ event, index, replayIndex, onSeek }: EventRowProps) {
  const badge = BADGES[event.type] ?? UNKNOWN_BADGE;
  return (
    <button
      type="button"
      aria-current={index === replayIndex ? "step" : undefined}
      className={classNames("focus-box", styles.event, replayIndex !== null && index > replayIndex && styles.ahead)}
      onClick={() => {
        onSeek(index);
      }}
    >
      <span className={styles.time}>{formatTimestamp(event._receivedAt)}</span>
      <span className={styles.badge} style={{ background: badge.bg, color: badge.fg }}>
        {badge.label}
      </span>
      <span className={styles.summary}>{eventSummary(event)}</span>
    </button>
  );
}
