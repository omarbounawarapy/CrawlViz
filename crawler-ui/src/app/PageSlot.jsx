import { Suspense } from "react";
import { ErrorBoundary } from "../features/errors";
import styles from "./PageSlot.module.css";

/**
 * Holds a page that loads on demand. A page that fails to load or draw leaves the shell and the
 * crawl state in place; opening another section starts afresh.
 */
export default function PageSlot({ section, children }) {
  return (
    <ErrorBoundary key={section}>
      <Suspense
        fallback={
          <p role="status" className={styles.loading}>
            Loading the page…
          </p>
        }
      >
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}
