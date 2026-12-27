import { useState } from "react";
import { useApiResource } from "../../shared/api";
import { Button, Explain } from "../../shared/ui";
import { SectionTitle } from "../common";
import { fetchPresets, type PresetGoal } from "./api";
import { ChangeList } from "./ChangeList";
import styles from "./GoalGuide.module.css";
import { goalMessages as copy } from "./messages";
import { presetChanges } from "./presetModel";
import type { SettingField } from "./settingsFields";
import type { SettingsValues } from "./settingsValues";

export interface GoalGuideProps {
  draft: SettingsValues;
  fields?: SettingField[];
  onChange: (path: string, value: unknown) => void;
}

interface GoalCardProps extends GoalGuideProps {
  id: string;
  goal: PresetGoal;
}

function GoalCard({ id, goal, draft, fields, onChange }: GoalCardProps) {
  const [open, setOpen] = useState(false);
  const changes = presetChanges(goal.values, draft, fields);
  const apply = () => {
    for (const { path, to } of changes) onChange(path, to);
  };
  return (
    <section aria-labelledby={id} className={styles.goal}>
      <h3 id={id} className={styles.name}>
        {goal.label}
      </h3>
      <p className={styles.about}>
        <Explain text={goal.description} />
      </p>
      {changes.length === 0 ? (
        <p className={styles.quiet}>{copy.matches}</p>
      ) : (
        <>
          <div className={styles.actions}>
            <Button variant="primary" onClick={apply}>
              {copy.apply}
            </Button>
            <Button
              variant="quiet"
              aria-expanded={open}
              onClick={() => {
                setOpen(!open);
              }}
            >
              {copy.toggleChanges(open, changes.length)}
            </Button>
          </div>
          {open ? <ChangeList changes={changes} /> : null}
        </>
      )}
    </section>
  );
}

/**
 * Starting points by what the crawl is for, each with the settings it would change against the
 * draft. Applying one only edits the draft.
 */
export default function GoalGuide(props: GoalGuideProps) {
  const { data: presets, error, refetch } = useApiResource("presets", fetchPresets);
  if (error) {
    return (
      <div role="alert">
        <p className={styles.problem}>{copy.loadFailed(error.message)}</p>
        <Button onClick={refetch}>{copy.retry}</Button>
      </div>
    );
  }
  if (!presets) return <p className={styles.quiet}>{copy.loading}</p>;
  const goals = Object.entries(presets.goals);
  if (goals.length === 0) return <p className={styles.quiet}>{copy.none}</p>;
  return (
    <div className={styles.guide}>
      <SectionTitle>{copy.title}</SectionTitle>
      <p className={styles.lead}>{copy.lead}</p>
      {goals.map(([name, goal]) => (
        <GoalCard key={name} id={`goal-${name}`} goal={goal} {...props} />
      ))}
    </div>
  );
}
