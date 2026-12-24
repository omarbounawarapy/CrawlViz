import type { CSSProperties } from "react";

import { classNames } from "../../shared/ui";
import type { RecordSlice } from "./recordSlices";
import styles from "./Scrubber.module.css";

/** The style that puts a mark at a share (0 to 1) of the band. */
const at = (share: number) => ({ "--at": share }) as CSSProperties;

/** The record as a band of bars; those up to `position` are played. */
export function ScrubberBand({ slices, position }: { slices: readonly RecordSlice[]; position: number }) {
  return (
    <div aria-hidden="true" className={styles.band}>
      {slices.map((slice) => (
        <span
          key={slice.from}
          className={classNames(
            styles.bar,
            slice.to >= 0 && slice.from <= position && styles.played,
            slice.error && styles.error,
          )}
          style={{ blockSize: `${String(Math.round(slice.height * 100))}%` }}
        />
      ))}
    </div>
  );
}

/** The hairline under the pointer. */
export function PointerLine({ share }: { share: number }) {
  return <span aria-hidden="true" className={styles.pointer} style={at(share)} />;
}

/** Where the replay stands: a notch on top of a rule through the band. */
export function Playhead({ share }: { share: number }) {
  return <span aria-hidden="true" className={styles.playhead} style={at(share)} />;
}

export interface EventNote {
  title: string;
  detail: string;
  spoken: string;
}

/** What is at the event under the pointer, as a margin note above the band. */
export function ScrubberNote({ note, share }: { note: EventNote; share: number }) {
  return (
    <div aria-hidden="true" className={styles.note} style={at(share)}>
      <span className={classNames("num", styles.event)}>{note.title}</span> <span className="num">{note.detail}</span>
    </div>
  );
}
