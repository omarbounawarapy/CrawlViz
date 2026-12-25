import { Button } from "../../shared/ui";
import styles from "./BlueprintList.module.css";
import { pageMessages as copy } from "./messages";

const LABEL_ID = "bp-list-label";

export interface BlueprintListProps {
  /** The file names; undefined while they are not known. */
  templates: string[] | undefined;
  selected: string | null;
  onOpen: (name: string) => void;
  onNew: () => void;
}

/** The saved blueprints, the open one marked, and the button for a new one. */
export function BlueprintList({ templates, selected, onOpen, onNew }: BlueprintListProps) {
  return (
    <>
      <div className={styles.heading}>
        <span id={LABEL_ID}>{copy.saved}</span>
        <Button onClick={onNew}>{copy.create}</Button>
      </div>
      <ul aria-labelledby={LABEL_ID} className={styles.list}>
        {templates?.length === 0 && <li className={styles.none}>{copy.none}</li>}
        {templates?.map((name) => (
          <li key={name}>
            <button
              type="button"
              aria-current={name === selected ? "true" : undefined}
              onClick={() => {
                if (name !== selected) onOpen(name);
              }}
            >
              <svg viewBox="0 0 9 9" aria-hidden="true">
                <rect x="0.5" y="0.5" width="8" height="8" />
              </svg>
              {name}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
