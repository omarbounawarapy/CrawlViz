import type { ReactNode } from "react";
import { Hint } from "../../../shared/ui";
import styles from "./Badge.module.css";

export interface BadgeProps {
  /** What the word means, for a word that needs it. */
  hint?: string;
  children: ReactNode;
}

/** One word about a setting, beside its name. */
export function Badge({ hint, children }: BadgeProps) {
  const word = <span className={styles.badge}>{children}</span>;
  return hint ? <Hint text={hint}>{word}</Hint> : word;
}
