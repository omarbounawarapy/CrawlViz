import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";

import { classNames } from "../../shared/ui";
import { recordSlices } from "./recordSlices";
import { Playhead, PointerLine, ScrubberBand, ScrubberNote, type EventNote } from "./ScrubberBand";
import styles from "./Scrubber.module.css";
import { timelineMessages } from "./messages";

// One bar with the gap after it, and the room left free at each end of the band.
const BAR_PITCH_PX = 5;
const BAR_GAP_PX = 2;
const INSET_PX = 8;
const WIDTH_BEFORE_MEASURING_PX = 600;

const KEY_STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
const SHIFT_FACTOR = 10;
const PAGE_STEPS: Readonly<Record<string, number>> = { PageDown: -50, PageUp: 50 };

export interface ScrubberProps {
  /** How many events the record holds. */
  total: number;
  /** The event the replay stands at, by index. */
  position: number;
  /** The type of every event, in order. */
  types: readonly string[];
  describe: (index: number) => EventNote;
  onSeek: (index: number) => void;
  /** Back to the newest event. */
  onLive?: () => void;
  /** Told before any seek a person makes, so a playing replay can pause. */
  onUserSeek?: () => void;
  disabled?: boolean;
}

function useWidth(element: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(WIDTH_BEFORE_MEASURING_PX);
  useEffect(() => {
    const measured = element.current;
    if (!measured || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      setWidth(measured.clientWidth);
    });
    observer.observe(measured);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return width;
}

/** The event a key moves to: null for a key the slider does not know. */
function keyTarget(event: KeyboardEvent, position: number): number | null {
  if (event.key === "Home") return 0;
  const step = KEY_STEPS[event.key];
  if (step !== undefined) return position + step * (event.shiftKey ? SHIFT_FACTOR : 1);
  const page = PAGE_STEPS[event.key];
  return page === undefined ? null : position + page;
}

/**
 * The replay scrubber: the event record drawn as a band of bars.
 *
 * Each bar is a slice of the record, as tall as the activity in it, so you can see where the
 * crawl was busy before you drag there. Hovering or dragging shows what is at that point in a
 * margin note, the same way the graph annotates a page. It is one slider for assistive tech:
 * arrow keys step by one event, Shift by ten, Page keys by fifty, Home to the start, End back
 * to live.
 */
export default function Scrubber(props: ScrubberProps) {
  const { total, position, types, describe, onSeek, onLive, onUserSeek, disabled = false } = props;
  const root = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [focused, setFocused] = useState(false);
  const width = useWidth(root);

  const last = Math.max(total - 1, 0);
  const room = Math.floor((width - 2 * INSET_PX + BAR_GAP_PX) / BAR_PITCH_PX);
  const slices = useMemo(() => recordSlices(types, total, room), [types, total, room]);
  const shareOf = (index: number) => (last > 0 ? index / last : 0);

  const seek = (index: number) => {
    onUserSeek?.();
    onSeek(Math.min(Math.max(index, 0), last));
  };
  const indexUnder = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const length = Math.max(box.width - 2 * INSET_PX, 1);
    return Math.round((Math.min(Math.max(event.clientX - box.left - INSET_PX, 0), length) / length) * last);
  };
  const stopDragging = () => {
    setDragging(false);
  };

  const shown = hovered ?? (dragging || focused ? position : null);
  return (
    <div
      ref={root}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Replay position"
      aria-orientation="horizontal"
      aria-valuemin={1}
      aria-valuemax={Math.max(total, 1)}
      aria-valuenow={Math.min(position + 1, Math.max(total, 1))}
      aria-valuetext={total ? describe(position).spoken : timelineMessages.noEvents}
      aria-disabled={disabled || undefined}
      className={classNames("focus-box", styles.scrubber)}
      onPointerDown={(event) => {
        if (disabled) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
        seek(indexUnder(event));
      }}
      onPointerMove={(event) => {
        if (disabled) return;
        const index = indexUnder(event);
        setHovered(index);
        if (dragging) seek(index);
      }}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      onPointerLeave={() => {
        if (!dragging) setHovered(null);
      }}
      onKeyDown={(event) => {
        if (disabled) return;
        const target = keyTarget(event, position);
        if (target === null && event.key !== "End") return;
        event.preventDefault();
        if (target === null) onLive?.();
        else seek(target);
      }}
      onFocus={() => {
        setFocused(true);
      }}
      onBlur={() => {
        setFocused(false);
      }}
    >
      <ScrubberBand slices={slices} position={position} />
      {hovered !== null && !disabled && <PointerLine share={shareOf(hovered)} />}
      <Playhead share={shareOf(position)} />
      {shown !== null && total > 0 && <ScrubberNote note={describe(shown)} share={shareOf(shown)} />}
    </div>
  );
}
