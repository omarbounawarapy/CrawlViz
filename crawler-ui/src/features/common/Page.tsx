import type { CSSProperties, ReactNode } from "react";
import { classNames } from "../../shared/ui";
import styles from "./Page.module.css";

const DEFAULT_WIDTH_PX = 760;
const PX_PER_REM = 16;

export interface PageProps {
  title: ReactNode;
  /** One plain sentence under the title. */
  lead?: ReactNode;
  /** The reading column's width at the default text size, in pixels. */
  width?: number;
  /** What stands beside the column on a wide screen, such as the page's own navigation. */
  aside?: ReactNode;
  children?: ReactNode;
}

/** The frame of every page but the graph: a title, a sentence of lead and one reading column. */
export function Page({ title, lead, width = DEFAULT_WIDTH_PX, aside, children }: PageProps) {
  const column = { "--page-width": `${String(width / PX_PER_REM)}rem` } as CSSProperties;
  return (
    <div className={styles.scroll}>
      <div className={styles.inner} style={column}>
        <div className={styles.aside}>{aside}</div>
        <div className={styles.content}>
          <h1 className={classNames(styles.title, Boolean(lead) && styles.introduced)}>{title}</h1>
          {lead && <p className={styles.lead}>{lead}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

export function SectionTitle({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className={styles.section}>
      {children}
    </h2>
  );
}

export interface RowProps {
  label: ReactNode;
  note?: ReactNode;
  /** The figure at the right end. */
  children?: ReactNode;
}

/** One ruled row: a label with an optional note on the left, a figure on the right. */
export function Row({ label, note, children }: RowProps) {
  return (
    <div className={styles.row}>
      <div className={styles.label}>
        {label}
        {note && <div className={styles.note}>{note}</div>}
      </div>
      <div className={styles.figure}>{children}</div>
    </div>
  );
}
