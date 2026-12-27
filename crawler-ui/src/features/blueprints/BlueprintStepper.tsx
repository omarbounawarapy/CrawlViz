import { useEffect, useRef } from "react";
import styles from "./BlueprintStepper.module.css";
import { STEPS, stepOf, type StepId } from "./blueprintSteps";
import { toolbarMessages as copy } from "./messages";
import type { BlueprintProblem } from "./validateBlueprint";

export interface BlueprintStepperProps {
  step: StepId;
  problems: BlueprintProblem[];
  onStep: (step: StepId) => void;
}

/** The form's steps; one that holds a field with an error is marked. */
export function BlueprintStepper({ step, problems, onStep }: BlueprintStepperProps) {
  const current = useRef<HTMLButtonElement>(null);
  // On a narrow screen the strip scrolls, and the step can change from the buttons under the form.
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [step]);

  return (
    <nav aria-label={copy.steps} className={styles.steps}>
      <ol>
        {STEPS.map(([id, name], index) => (
          <li key={id}>
            <button
              ref={id === step ? current : undefined}
              type="button"
              aria-current={id === step ? "step" : undefined}
              onClick={() => {
                onStep(id);
              }}
            >
              <span className={styles.number}>{index + 1}</span>
              {name}
              {problems.some((problem) => stepOf(problem.id) === id) && (
                <svg viewBox="0 0 9 9" role="img" aria-label={copy.hasErrors}>
                  <path d="M4.5 0.5 8.5 8.5H0.5Z" />
                </svg>
              )}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
