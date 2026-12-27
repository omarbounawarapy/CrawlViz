import { Select } from "../../shared/ui";
import type { BlueprintSummary } from "./api";
import { runMessages as copy } from "./messages";
import styles from "./RunPage.module.css";

export interface BlueprintSelectProps {
  id: string;
  blueprints: BlueprintSummary[];
  selected: string;
  onSelect: (file: string) => void;
}

/** The stored blueprints, each with its topic. */
export function BlueprintSelect({ id, blueprints, selected, onSelect }: BlueprintSelectProps) {
  return (
    <Select
      id={id}
      className={styles.select}
      value={selected}
      onChange={(event) => {
        onSelect(event.target.value);
      }}
    >
      {blueprints.length === 0 && <option value="">{copy.noBlueprints}</option>}
      {blueprints.map(({ file, name, topic }) => (
        <option key={file} value={file}>
          {topic ? `${name}: ${topic}` : name}
        </option>
      ))}
    </Select>
  );
}
