import type { ReactNode } from "react";

import { classNames } from "../classNames";
import styles from "./Status.module.css";

export interface StatusProps {
  ok: boolean;
  /**
   * Announced when it changes. Turn it off for a status in a table row, where a live region
   * per row would read the whole table out.
   */
  live?: boolean;
  children: ReactNode;
}

/** A mark and a word in the line of text. The mark's shape carries the state, not its hue alone. */
export function Status({ ok, live = true, children }: StatusProps) {
  return (
    <span role={live ? "status" : undefined} className={classNames(styles.status, !ok && styles.failed)}>
      <svg className={styles.mark} viewBox="0 0 9 9" aria-hidden="true">
        {ok ? <rect x="0.5" y="0.5" width="8" height="8" /> : <path d="M4.5 0.5 8.5 8.5H0.5Z" />}
      </svg>
      {children}
    </span>
  );
}
