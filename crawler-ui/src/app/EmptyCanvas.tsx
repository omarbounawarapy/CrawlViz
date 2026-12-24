import { Button } from "../shared/ui";
import styles from "./EmptyCanvas.module.css";
import { appMessages } from "./messages";

export interface EmptyCanvasProps {
  onRun: () => void;
  onDemo: () => void;
}

/** The graph page before any crawl: what the app does and the two ways to start. */
export default function EmptyCanvas({ onRun, onDemo }: EmptyCanvasProps) {
  const copy = appMessages.empty;
  return (
    <div className={styles.canvas}>
      <div className={styles.text}>
        <h1 className={styles.title}>{copy.title}</h1>
        <p className={styles.lead}>{copy.lead}</p>
        <div className={styles.actions}>
          <Button variant="primary" onClick={onRun}>
            {copy.run}
          </Button>
          <Button onClick={onDemo}>{copy.sample}</Button>
        </div>
      </div>
    </div>
  );
}
