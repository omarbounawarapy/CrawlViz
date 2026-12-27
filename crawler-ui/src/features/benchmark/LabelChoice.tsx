import { useRef, type KeyboardEvent } from "react";
import { nextChoice } from "../common";
import styles from "./LabelChoice.module.css";
import { GRADE_NAMES, GRADES, type Grade } from "./labels";
import type { Answer } from "./useAuditAnswers";

export interface LabelChoiceProps {
  /** The id of the element that names the page. */
  labelledBy: string;
  value: Answer;
  onPick: (label: Grade) => void;
  onFocus: () => void;
  /** Gets every key that does not move between the labels. */
  onKeyDown: (event: KeyboardEvent) => void;
}

/**
 * The labels as a radio group (WAI pattern): every arrow key moves the answer, Tab leaves the group.
 * Its buttons also carry the single-key answers and the "current item" focus, so no list element needs a handler.
 */
export default function LabelChoice({ labelledBy, value, onPick, onFocus, onKeyDown }: LabelChoiceProps) {
  const buttons = useRef(new Map<Grade, HTMLButtonElement>());
  const tabStop = GRADES.find((grade) => grade === value) ?? GRADES[0];
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={styles.choices}>
      {GRADES.map((grade, index) => (
        <button
          key={grade}
          type="button"
          role="radio"
          aria-checked={grade === value}
          tabIndex={grade === tabStop ? 0 : -1}
          className={styles.choice}
          ref={(element) => {
            if (element) buttons.current.set(grade, element);
            else buttons.current.delete(grade);
          }}
          onClick={() => {
            onPick(grade);
          }}
          onFocus={onFocus}
          onKeyDown={(event) => {
            const next = nextChoice(event, index, GRADES.length);
            const moved = next === null ? undefined : GRADES[next];
            if (moved === undefined) {
              onKeyDown(event);
              return;
            }
            onPick(moved);
            buttons.current.get(moved)?.focus();
          }}
        >
          {GRADE_NAMES[grade]}
        </button>
      ))}
    </div>
  );
}
