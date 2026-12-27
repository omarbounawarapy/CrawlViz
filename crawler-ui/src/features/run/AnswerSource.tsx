import { useId } from "react";
import type { LlmAnswers } from "../runs";
import { answerMessages as copy } from "./messages";
import styles from "./AnswerSource.module.css";

export interface AnswerSourceProps {
  /** Prompts of the run being repeated that have an answer to reuse. */
  recorded: number;
  value: LlmAnswers;
  disabled: boolean;
  onChange: (value: LlmAnswers) => void;
}

const CHOICES = ["ask_model", "recorded", "recorded_then_model"] as const satisfies readonly LlmAnswers[];

/** Where a repeated run gets its LLM scores: from the model again or from what it recorded. */
export function AnswerSource({ recorded, value, disabled, onChange }: AnswerSourceProps) {
  const id = useId();
  return (
    <fieldset className={styles.choices} disabled={disabled}>
      <legend>{copy.title}</legend>
      <p>{copy.recorded(recorded)}</p>
      {CHOICES.map((choice) => (
        <div key={choice} className={styles.choice}>
          <input
            type="radio"
            id={`${id}-${choice}`}
            name={id}
            checked={value === choice}
            aria-describedby={`${id}-${choice}-note`}
            onChange={() => {
              onChange(choice);
            }}
          />
          <label htmlFor={`${id}-${choice}`}>{copy.choices[choice].label}</label>
          <p id={`${id}-${choice}-note`}>{copy.choices[choice].note}</p>
        </div>
      ))}
    </fieldset>
  );
}
