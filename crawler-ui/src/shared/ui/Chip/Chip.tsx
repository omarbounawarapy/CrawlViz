import type { ReactNode } from "react";

import styles from "./Chip.module.css";

export interface ChipProps {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}

/** A toggle among others, such as a filter: filled ink while it is on. */
export function Chip({ pressed, onClick, children }: ChipProps) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} className={styles.chip}>
      {children}
    </button>
  );
}
