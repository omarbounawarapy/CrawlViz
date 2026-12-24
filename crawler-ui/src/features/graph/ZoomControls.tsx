import type { ReactNode } from "react";

import { formatPercent } from "../../shared/lib";
import { ZOOM_MAX, ZOOM_MIN } from "./graphConstants";
import { graphMessages as copy } from "./messages";
import styles from "./ZoomControls.module.css";

// Rounding can stop the zoom a hair before its limit; that still counts as the limit.
const AT_LIMIT = 0.01;

interface ZoomButtonProps {
  label: string;
  shortcut: string;
  onClick: () => void;
  disabled?: boolean;
  /** The icon's strokes on a 16 by 16 grid. */
  children: ReactNode;
}

function ZoomButton({ label, shortcut, onClick, disabled, children }: ZoomButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={copy.withShortcut(label, shortcut)}
      className={styles.button}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" className={styles.icon}>
        {children}
      </svg>
    </button>
  );
}

export interface ZoomControlsProps {
  /** The zoom now: 1 is full size. */
  k: number;
  /** False while no page is selected. */
  canFocus: boolean;
  onIn: () => void;
  onOut: () => void;
  onFit: () => void;
  onFocus: () => void;
}

/** Step in and out, fit everything, centre on the selection. */
export default function ZoomControls({ k, canFocus, onIn, onOut, onFit, onFocus }: ZoomControlsProps) {
  return (
    <div role="group" aria-label={copy.zoom} className={styles.controls}>
      <output className={styles.level} aria-label={copy.zoomLevel}>
        {formatPercent(k)}
      </output>
      <ZoomButton label={copy.zoomIn} shortcut="+" onClick={onIn} disabled={k >= ZOOM_MAX * (1 - AT_LIMIT)}>
        <path d="M3 8h10M8 3v10" />
      </ZoomButton>
      <ZoomButton label={copy.zoomOut} shortcut="-" onClick={onOut} disabled={k <= ZOOM_MIN * (1 + AT_LIMIT)}>
        <path d="M3 8h10" />
      </ZoomButton>
      <ZoomButton label={copy.zoomFit} shortcut="0" onClick={onFit}>
        <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
      </ZoomButton>
      <ZoomButton label={copy.zoomFocus} shortcut="F" onClick={onFocus} disabled={!canFocus}>
        <circle cx="8" cy="8" r="2.2" />
        <path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3" />
      </ZoomButton>
    </div>
  );
}
