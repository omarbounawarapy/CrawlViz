import type { ReactNode } from "react";
import { failureText, type ApiResource } from "../../shared/api";
import styles from "./Benchmark.module.css";
import { pageMessages as copy } from "./messages";

export interface LoadingProps<T> {
  state: ApiResource<T>;
  children: (data: T) => ReactNode;
}

/** Shows why a load failed or that it runs, otherwise what `children` makes of the data. */
export default function Loading<T>({ state, children }: LoadingProps<T>) {
  if (state.error)
    return (
      <p role="alert" className={styles.failure}>
        {failureText(state.error)}
      </p>
    );
  if (state.data === undefined)
    return (
      <p role="status" className={styles.waiting}>
        {copy.loading}
      </p>
    );
  return <>{children(state.data)}</>;
}
