import { useState } from "react";
import { Button } from "../../shared/ui";
import { SettingsEditor, type ChangedWords } from "../config";
import { overrideMessages as copy } from "./messages";
import { OverridesFilter, type ShownSettings } from "./OverridesFilter";
import styles from "./RunOverrides.module.css";
import { RunSettingsInUse } from "./RunSettingsInUse";
import { useRunSettingsDraft } from "./useRunSettingsDraft";

const PRIORITY_STRATEGY = "scoring_cascade.default_priority_strategy";
const THIS_RUN: ChangedWords = { label: copy.changedLabel, hint: copy.changedHint };
const ALL_BASIC: ShownSettings = { query: "", section: "", advanced: false };

export interface RunOverridesProps {
  /** Hears the changes as a patch to the saved settings; the same function on every render. */
  onPatch: (patch: Record<string, unknown>) => void;
  disabled?: boolean;
  /** Changes to begin with, such as the settings of an earlier run; the panel then opens by itself. */
  initial?: Record<string, unknown> | null;
  /** The priority strategy the blueprint names, which wins over the one in the settings. */
  blueprintStrategy?: string | null;
}

/**
 * Settings for one run only. Starts from the saved settings; whatever is changed here is sent as
 * `overrides` with the run and never saved.
 */
export function RunOverrides({
  onPatch,
  disabled = false,
  initial = null,
  blueprintStrategy = null,
}: RunOverridesProps) {
  const [open, setOpen] = useState(initial !== null);
  const [shown, setShown] = useState(ALL_BASIC);
  const { error, reload, loaded, overridden, change, clear } = useRunSettingsDraft(initial, onPatch);
  const isChanged = overridden.length > 0;

  return (
    <section aria-label={copy.region} className={styles.overrides}>
      <Button
        variant="quiet"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {copy.toggle(open, overridden.length)}
      </Button>
      {loaded && <RunSettingsInUse {...loaded} />}
      {open && (
        <div className={styles.panel}>
          <p className={styles.scope}>{copy.scope}</p>
          {error && (
            <div role="alert">
              <p className={styles.problem}>{copy.loadFailed(error.message)}</p>
              <Button onClick={reload}>{copy.retry}</Button>
            </div>
          )}
          {loaded && (
            <>
              <OverridesFilter
                shown={shown}
                onChange={setShown}
                sections={loaded.sections}
                onClear={isChanged ? clear : null}
              />
              {isChanged && (
                <div className={styles.overridden}>
                  <p>{copy.overridden(overridden.length)}</p>
                  <ul>
                    {overridden.map(({ path, label, fromText, toText }) => (
                      <li key={path}>
                        {label}: {toText} → {fromText}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <SettingsEditor
                fields={loaded.fields}
                draft={loaded.draft}
                defaults={loaded.defaults}
                saved={loaded.saved}
                onChange={change}
                query={shown.query}
                showAdvanced={shown.advanced}
                section={shown.section || undefined}
                sectionOrder={loaded.sections}
                changedWords={THIS_RUN}
                notes={blueprintStrategy ? { [PRIORITY_STRATEGY]: copy.blueprintWins(blueprintStrategy) } : undefined}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}
