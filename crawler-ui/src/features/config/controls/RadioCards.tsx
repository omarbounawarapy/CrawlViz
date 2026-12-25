import { useRef, type ReactNode } from "react";
import { nextChoice } from "../../common";
import styles from "./RadioCards.module.css";

export interface RadioCard<Value extends string> {
  value: Value;
  title: string;
  text: string;
  /** More lines under the text. */
  details?: ReactNode;
}

export interface RadioCardsProps<Value extends string> {
  label: string;
  cards: RadioCard<Value>[];
  /** The chosen card, or null when none is. */
  value: Value | null;
  onChange: (value: Value) => void;
}

/** A few choices that need a sentence each, one of them chosen. The arrow keys move the choice. */
export function RadioCards<Value extends string>({ label, cards, value, onChange }: RadioCardsProps<Value>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // With nothing chosen, the first card keeps the tab stop, so the group stays reachable.
  const tabStop = Math.max(
    cards.findIndex((card) => card.value === value),
    0,
  );
  return (
    <div role="radiogroup" aria-label={label} className={styles.cards}>
      {cards.map((card, index) => (
        <button
          key={card.value}
          type="button"
          role="radio"
          aria-checked={card.value === value}
          tabIndex={index === tabStop ? 0 : -1}
          ref={(button) => {
            buttons.current[index] = button;
          }}
          className={styles.card}
          onClick={() => {
            onChange(card.value);
          }}
          onKeyDown={(event) => {
            const next = nextChoice(event, index, cards.length);
            const chosen = next === null ? undefined : cards[next];
            if (next === null || !chosen) return;
            onChange(chosen.value);
            buttons.current[next]?.focus();
          }}
        >
          <span className={styles.title}>{card.title}</span>
          <span className={styles.text}>{card.text}</span>
          {card.details}
        </button>
      ))}
    </div>
  );
}
