import { useId } from "react";
import { formatCount, plural } from "../../shared/lib";
import type { LlmAnswers } from "../runs";
import styles from "./AnswerSource.module.css";

export interface AnswerSourceProps {
  /** Prompts of the run being repeated that have an answer to reuse. */
  recorded: number;
  value: LlmAnswers;
  disabled: boolean;
  onChange: (value: LlmAnswers) => void;
}

const CHOICES: { value: LlmAnswers; label: string; note: string }[] = [
  { value: "ask_model", label: "Ask the model again", note: "Every LLM call is made and paid for as usual." },
  {
    value: "recorded",
    label: "Use the recorded answers only",
    note: "No LLM call is made. Links the run has no answer about are ranked without the LLM.",
  },
  {
    value: "recorded_then_model",
    label: "Use the recorded answers, and ask the model for the rest",
    note: "Only prompts the run never sent cost a call.",
  },
];

/** Where a repeated run gets its LLM scores: from the model again or from what it recorded. */
export function AnswerSource({ recorded, value, disabled, onChange }: AnswerSourceProps) {
  const id = useId();
  return (
    <fieldset className={styles.choices} disabled={disabled}>
      <legend>LLM answers</legend>
      <p>
        This run recorded {formatCount(recorded)} {plural(recorded, "answer", "answers")}. A changed setting can lead to
        other pages or other groups of links, and those have no recorded answer.
      </p>
      {CHOICES.map((choice) => (
        <div key={choice.value} className={styles.choice}>
          <input
            type="radio"
            id={`${id}-${choice.value}`}
            name={id}
            checked={value === choice.value}
            aria-describedby={`${id}-${choice.value}-note`}
            onChange={() => {
              onChange(choice.value);
            }}
          />
          <label htmlFor={`${id}-${choice.value}`}>{choice.label}</label>
          <p id={`${id}-${choice.value}-note`}>{choice.note}</p>
        </div>
      ))}
    </fieldset>
  );
}
