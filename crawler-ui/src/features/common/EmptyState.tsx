import type { ReactNode } from "react";
import styles from "./EmptyState.module.css";

/** One sentence for a list or panel with nothing in it yet. */
export default function EmptyState({ children }: { children: ReactNode }) {
  return <p className={styles.empty}>{children}</p>;
}
