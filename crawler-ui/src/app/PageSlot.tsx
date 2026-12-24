import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "../features/errors";
import styles from "./PageSlot.module.css";
import { appMessages } from "./messages";

export interface PageSlotProps {
  section: string;
  children: ReactNode;
}

/**
 * Holds a page that loads on demand. A page that fails to load or draw leaves the shell and the
 * crawl state in place; opening another section starts afresh.
 */
export default function PageSlot({ section, children }: PageSlotProps) {
  return (
    <ErrorBoundary key={section}>
      <Suspense
        fallback={
          <p role="status" className={styles.loading}>
            {appMessages.loadingPage}
          </p>
        }
      >
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}
