import { useCallback, useMemo, useState } from "react";
import { formatClock, formatCount } from "../../shared/lib";
import { Button, classNames } from "../../shared/ui";
import type { LoggedEvent } from "../crawl-session";
import EventList from "./EventList";
import Scrubber from "./Scrubber";
import type { EventNote } from "./ScrubberBand";
import styles from "./TimelineDock.module.css";
import TransportButton from "./TransportButton";
import { timelineMessages as copy } from "./messages";
import usePlayback, { type Playback } from "./usePlayback";

export interface TimelineDockProps {
  eventLog: readonly LoggedEvent[];
  /** The event the replay stands at; null while the newest is shown. */
  replayIndex: number | null;
  onSeek: (index: number) => void;
  onExitReplay: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  /** A finished recording: its last event is the end, not "live". */
  recorded?: boolean;
}

/** How many pages had been found by each event. */
function pagesByEvent(eventLog: readonly LoggedEvent[]): number[] {
  let pages = 0;
  return eventLog.map((event) => {
    if (event.type === "NODE_ADDED") pages += 1;
    else if (event.type === "SNAPSHOT_FULL") pages = event.nodes.length;
    return pages;
  });
}

/** Says what the record holds at one event: its number, when it came and the pages found by then. */
function useNotes(eventLog: readonly LoggedEvent[]): (index: number) => EventNote {
  const pagesAt = useMemo(() => pagesByEvent(eventLog), [eventLog]);
  return useCallback(
    (index: number) => {
      const event = eventLog[index];
      const clock = event ? formatClock(event._receivedAt) : "";
      const count = pagesAt[index] ?? 0;
      const title = copy.eventOf(formatCount(index + 1), formatCount(eventLog.length));
      const pages = copy.pages(formatCount(count), count === 1);
      return { title, detail: clock ? `${clock} · ${pages}` : pages, spoken: copy.spoken(title, pages, clock) };
    },
    [eventLog, pagesAt],
  );
}

interface TransportProps {
  playback: Playback;
  position: number;
  last: number;
  /** There is nothing to replay yet. */
  none: boolean;
  isReplaying: boolean;
  recorded: boolean;
}

function Transport({ playback, position, last, none, isReplaying, recorded }: TransportProps) {
  const { playing, speed } = playback;
  return (
    <div className={styles.transport}>
      <TransportButton label={copy.toStart} icon="start" disabled={none} onClick={playback.goToStart} />
      <TransportButton
        label={copy.previous}
        icon="back"
        disabled={position <= 0}
        onClick={() => {
          playback.stepBy(-1);
        }}
      />
      <TransportButton
        label={playing ? copy.pause : copy.play}
        icon={playing ? "pause" : "play"}
        disabled={none}
        pressed={playing}
        onClick={playback.togglePlay}
      />
      <TransportButton
        label={copy.next}
        icon="forward"
        disabled={position >= last}
        onClick={() => {
          playback.stepBy(1);
        }}
      />
      <TransportButton
        label={recorded ? copy.toEnd : copy.returnToLive}
        icon="live"
        disabled={!isReplaying}
        onClick={playback.goLive}
      />
      <Button
        className={styles.speed}
        disabled={none}
        aria-label={copy.speedIs(formatCount(speed))}
        title={copy.speed}
        onClick={playback.nextSpeed}
      >
        {formatCount(speed)}×
      </Button>
    </div>
  );
}

/** The types left out of the list. Pipeline events outnumber the rest, and Measurements sums them up. */
function useHiddenTypes() {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set(["PIPELINE_EVENT"]));
  const toggle = (type: string) => {
    const next = new Set(hidden);
    if (!next.delete(type)) next.add(type);
    setHidden(next);
  };
  return { hidden, toggle };
}

/**
 * The record of the crawl, docked under the graph.
 *
 * Folded it is one row: replay state, the scrubber and a button for the events. Moving the scrubber
 * replays the whole crawl to that event; the graph above and the annotation beside it follow.
 */
export default function TimelineDock(props: TimelineDockProps) {
  const { eventLog, replayIndex, onSeek, onExitReplay, expanded, onToggleExpanded, recorded = false } = props;
  const { hidden, toggle } = useHiddenTypes();
  const types = useMemo(() => eventLog.map((event) => event.type), [eventLog]);
  const noteAt = useNotes(eventLog);

  const last = Math.max(eventLog.length - 1, 0);
  const position = replayIndex ?? last;
  const isReplaying = replayIndex !== null;
  const none = eventLog.length === 0;
  const playback = usePlayback({ position, last, isReplaying, onSeek, onExitReplay });

  return (
    <section aria-label={copy.title} className={classNames(styles.dock, expanded && styles.expanded)}>
      <div className={styles.bar}>
        <div className={styles.mode}>
          {isReplaying ? (
            <Button onClick={playback.goLive}>{copy.returnToLive}</Button>
          ) : recorded ? (
            copy.end
          ) : (
            copy.live
          )}
        </div>
        <Transport {...{ playback, position, last, none, isReplaying, recorded }} />
        <div className={styles.scrub}>
          <Scrubber
            total={eventLog.length}
            position={position}
            types={types}
            describe={noteAt}
            disabled={none}
            onSeek={onSeek}
            onLive={playback.goLive}
            onUserSeek={playback.pause}
          />
        </div>
        {/* A live count would read out every step of a replay; it stays quiet while playing. */}
        <output aria-live={playback.playing ? "off" : "polite"} className={styles.count}>
          {none ? copy.noEvents : noteAt(position).title}
        </output>
        <Button aria-expanded={expanded} aria-controls="timeline-events" onClick={onToggleExpanded}>
          {expanded ? copy.hideEvents : copy.showEvents}
        </Button>
      </div>
      {expanded && (
        <EventList
          eventLog={eventLog}
          replayIndex={replayIndex}
          hidden={hidden}
          onToggleType={toggle}
          onSeek={onSeek}
        />
      )}
    </section>
  );
}
