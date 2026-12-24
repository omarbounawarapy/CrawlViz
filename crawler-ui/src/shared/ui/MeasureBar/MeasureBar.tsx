import type { CSSProperties, ReactNode } from "react";

import { classNames } from "../classNames";
import styles from "./MeasureBar.module.css";

export interface MeasureBarProps {
  label: ReactNode;
  /** The figure in words, at the end of the bar. The bar itself is hidden from assistive tech. */
  value: ReactNode;
  /** How much of the bar is filled, from 0 to 1. */
  share: number;
  /** A CSS colour for what the bar measures; ink when left out. */
  colour?: string;
  /** A thick, outlined bar, for a measure that is read by its colour too. */
  tall?: boolean;
  /** Drawn in stripes, for a measure below zero. */
  hatched?: boolean;
}

/** One measure of several alike: its name, a bar to compare it with the others, and its figure. */
export function MeasureBar({ label, value, share, colour, tall = false, hatched = false }: MeasureBarProps) {
  const drawn = { "--share": Math.min(Math.max(share, 0), 1), "--bar-colour": colour } as CSSProperties;
  return (
    <div className={styles.bar}>
      <span className={styles.label}>{label}</span>
      <div aria-hidden="true" className={classNames(styles.track, tall && styles.tall)}>
        <div className={classNames(styles.fill, hatched && styles.hatched)} style={drawn} />
      </div>
      <span className={styles.value}>{value}</span>
    </div>
  );
}
