import { Button } from "../../shared/ui";
import { suggestionMessages as copy } from "./messages";
import type { Suggestion } from "./suggestions";
import styles from "./SuggestionsStrip.module.css";

export interface SuggestionsStripProps {
  items: Suggestion[];
  onApply: (suggestion: Suggestion) => void;
  onDismiss: (id: string) => void;
}

/** Suggestions for the open section, each with a one-click fix (when there is a safe one) and a dismiss. */
export default function SuggestionsStrip({ items, onApply, onDismiss }: SuggestionsStripProps) {
  if (items.length === 0) return null;
  return (
    <ul aria-label={copy.list} className={styles.list}>
      {items.map((suggestion) => (
        <li key={suggestion.id} className={styles.item}>
          <span id={`suggestion-${suggestion.id}`} className={styles.text}>
            {suggestion.text}
          </span>
          {suggestion.fix ? (
            <Button
              onClick={() => {
                onApply(suggestion);
              }}
            >
              {suggestion.fix.label}
            </Button>
          ) : null}
          <Button
            variant="quiet"
            aria-describedby={`suggestion-${suggestion.id}`}
            onClick={() => {
              onDismiss(suggestion.id);
            }}
          >
            {copy.dismiss}
          </Button>
        </li>
      ))}
    </ul>
  );
}
