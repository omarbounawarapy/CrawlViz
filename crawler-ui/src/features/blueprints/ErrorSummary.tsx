import styles from "./ErrorSummary.module.css";
import { toolbarMessages as copy } from "./messages";
import type { BlueprintProblem } from "./validateBlueprint";

export interface ErrorSummaryProps {
  problems: BlueprintProblem[];
  onFocusField: (id: string) => void;
}

/** What to fix before saving; each line takes the reader to its field. */
export function ErrorSummary({ problems, onFocusField }: ErrorSummaryProps) {
  return (
    <div role="alert" className={styles.summary}>
      <p>{copy.toFix(problems.length)}</p>
      <ul>
        {problems.map(({ id, message }) => (
          <li key={`${id} ${message}`}>
            <button
              type="button"
              onClick={() => {
                onFocusField(id);
              }}
            >
              {message}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
