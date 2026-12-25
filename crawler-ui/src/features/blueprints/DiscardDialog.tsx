import { useEffect, useRef } from "react";
import { Button } from "../../shared/ui";
import styles from "./DiscardDialog.module.css";
import { discardMessages as copy } from "./messages";

const QUESTION_ID = "bp-discard-q";

export interface DiscardDialogProps {
  onDiscard: () => void;
  onKeep: () => void;
}

/** Asks, inline, before unsaved edits are dropped. */
export function DiscardDialog({ onDiscard, onKeep }: DiscardDialogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialog.current?.focus();
  }, []);
  return (
    <div
      ref={dialog}
      role="alertdialog"
      aria-label={copy.title}
      aria-describedby={QUESTION_ID}
      tabIndex={-1}
      className={styles.dialog}
    >
      <span id={QUESTION_ID}>{copy.question}</span>
      <Button onClick={onDiscard}>{copy.discard}</Button>
      <Button onClick={onKeep}>{copy.keep}</Button>
    </div>
  );
}
