import { Button } from "../../shared/ui";
import { pageMessages as copy } from "./messages";
import styles from "./QueueOrder.module.css";

export interface QueueOrderProps {
  strategy: string;
  onOpenPriority: () => void;
}

/** Names the strategy that orders the queue, which is chosen on another section. */
export default function QueueOrder({ strategy, onOpenPriority }: QueueOrderProps) {
  return (
    <p className={styles.order}>
      {copy.queueOrder}
      <strong className={styles.strategy}>{strategy}</strong>
      {copy.queueOrderPlace}
      <Button variant="quiet" onClick={onOpenPriority}>
        {copy.openPriority}
      </Button>
    </p>
  );
}
