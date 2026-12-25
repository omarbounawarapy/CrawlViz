import { Button, Chip, TextInput } from "../../shared/ui";
import { toolbarMessages as copy } from "./messages";
import styles from "./SettingsToolbar.module.css";
import type { SettingsDraft } from "./useSettingsDraft";

const SEARCH_ID = "config-search";
const COUNT_ID = "config-search-count";

/** What the settings page is searched for and shows. */
export interface SettingsFilter {
  query: string;
  showAdvanced: boolean;
}

export interface SettingsToolbarProps {
  settings: SettingsDraft;
  /** A crawl is running, so live settings can be applied to it. */
  running: boolean;
  filter: SettingsFilter;
  onFilter: (filter: SettingsFilter) => void;
  /** How many settings the search finds, announced as it is typed (WCAG 4.1.3). */
  matchCount: number;
}

/** Search, the Advanced switch and the actions on the draft; it stays on screen while the page scrolls. */
export default function SettingsToolbar({ settings, running, filter, onFilter, matchCount }: SettingsToolbarProps) {
  const { dirty, blocked, saving, hasLive, unsavedIn } = settings;
  const { query, showAdvanced } = filter;
  return (
    <div className={styles.toolbar}>
      <label htmlFor={SEARCH_ID} className={styles.label}>
        {copy.search}
      </label>
      <TextInput
        id={SEARCH_ID}
        type="search"
        placeholder={copy.searchExample}
        value={query}
        aria-describedby={query ? COUNT_ID : undefined}
        className={styles.search}
        onChange={(event) => {
          onFilter({ ...filter, query: event.target.value });
        }}
      />
      <span id={COUNT_ID} role="status" className="sr-only">
        {query ? copy.matches(matchCount) : null}
      </span>
      <Chip
        pressed={showAdvanced}
        onClick={() => {
          onFilter({ ...filter, showAdvanced: !showAdvanced });
        }}
      >
        {copy.advanced}
      </Chip>
      <div className={styles.actions}>
        {dirty ? <span className={styles.unsaved}>{copy.unsavedIn(unsavedIn.join(", "))}</span> : null}
        <Button variant="quiet" disabled={!dirty} onClick={settings.revert}>
          {copy.revert}
        </Button>
        {running ? (
          <Button disabled={!hasLive || blocked || saving} onClick={() => void settings.applyLive()}>
            {copy.applyLive}
          </Button>
        ) : null}
        <Button variant="primary" disabled={!dirty || blocked || saving} onClick={() => void settings.save()}>
          {copy.save(saving, dirty)}
        </Button>
      </div>
    </div>
  );
}
