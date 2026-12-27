import type { ReactNode } from "react";
import styles from "./Notice.module.css";
import type { DraftStatus } from "./useSettingsDraft";

export interface NoticeProps {
  status: DraftStatus;
  /** What can be done about it. */
  children?: ReactNode;
}

/** What the last action did, announced as it appears. */
export function Notice({ status: { ok, text }, children }: NoticeProps) {
  return (
    <p role="status" data-failed={!ok || undefined} className={styles.notice}>
      {text} {children}
    </p>
  );
}
