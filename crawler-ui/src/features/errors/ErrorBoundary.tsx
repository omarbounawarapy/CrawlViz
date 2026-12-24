import { Component, type ErrorInfo, type ReactNode } from "react";
import styles from "./ErrorBoundary.module.css";
import { errorMessages } from "./messages";

interface State {
  /** What was thrown, which need not be an Error; undefined while all is well. */
  problem?: { thrown: unknown };
}

const wordsOf = (thrown: unknown) => (thrown instanceof Error ? thrown.message : String(thrown));

/**
 * Last line of defence: a render error shows this instead of a blank page.
 * It uses no app components, so it cannot fail the same way the thing it is catching did.
 */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = {};

  static getDerivedStateFromError(thrown: unknown): State {
    return { problem: { thrown } };
  }

  override componentDidCatch(thrown: unknown, info: ErrorInfo) {
    console.error("Unhandled UI error:", thrown, info.componentStack);
  }

  private readonly returnToGraph = () => {
    window.location.hash = "#/graph";
    this.setState({ problem: undefined });
  };

  override render() {
    const { problem } = this.state;
    if (!problem) return this.props.children;
    const copy = errorMessages.crashed;
    return (
      <div role="alert" className={styles.crashed}>
        <div className={styles.text}>
          <h1 className={styles.title}>{copy.title}</h1>
          <p className={styles.lead}>{copy.lead}</p>
          <pre className={styles.detail}>{wordsOf(problem.thrown)}</pre>
          <div className={styles.actions}>
            <button
              type="button"
              className={`${styles.action ?? ""} ${styles.main ?? ""}`}
              onClick={() => {
                window.location.reload();
              }}
            >
              {copy.reload}
            </button>
            <button type="button" className={styles.action} onClick={this.returnToGraph}>
              {copy.toGraph}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
