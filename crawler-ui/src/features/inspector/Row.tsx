import type { ReactNode } from "react";
import { MISSING } from "../../shared/lib";
import styles from "./Row.module.css";

/** One term and its value; a run of Rows sits inside a <dl>. */
export default function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className={styles.row}>
      <dt className={styles.term}>{label}</dt>
      <dd className={styles.value}>{value ?? MISSING}</dd>
    </div>
  );
}
