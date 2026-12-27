import { useEffect, useState } from "react";
import { useRoute } from "../../hooks/useRoute";
import { failureText, useApiResource } from "../../shared/api";
import { Button, ConfirmButton } from "../../shared/ui";
import { Page } from "../common";
import { fetchCrawlStatus, type CrawlStatus } from "../crawl-session";
import styles from "./ConfigPage.module.css";
import SettingsEditor from "./editor/SettingsEditor";
import GlossaryScope from "./GlossaryScope";
import GoalGuide from "./GoalGuide";
import { SECTION_GROUPS } from "./intentGroups";
import { pageMessages as copy } from "./messages";
import { Notice } from "./Notice";
import KeysPanel from "./panels/KeysPanel";
import PresetsPanel from "./panels/PresetsPanel";
import { fieldExtras, HIDDEN_PATHS, sectionExtras } from "./sectionExtras";
import { SectionIndex, SectionPicker, type ConfigSection } from "./SectionNav";
import { matches, sectionSlug } from "./settingsFields";
import SettingsToolbar, { type SettingsFilter } from "./SettingsToolbar";
import type { SettingsValues } from "./settingsValues";
import { suggest } from "./suggestions";
import SuggestionsStrip from "./SuggestionsStrip";
import { KEYS, PRESETS, START, useConfigSections } from "./useConfigSections";
import useSettingsDraft, { type SettingsDraft } from "./useSettingsDraft";

const STATUS_POLL_MS = 4000;

/** How the crawl is doing, asked again every few seconds. */
function useCrawlStatus(): CrawlStatus | undefined {
  const { data, refetch } = useApiResource("status", fetchCrawlStatus);
  useEffect(() => {
    const timer = setInterval(refetch, STATUS_POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [refetch]);
  return data;
}

/** The settings once they are loaded. */
interface LoadedDraft {
  draft: SettingsValues;
  saved: SettingsValues;
  defaults: SettingsValues;
}

interface SectionProps extends LoadedDraft {
  settings: SettingsDraft;
  current: ConfigSection;
}

/** The hints for the open section, until they are followed or dismissed. */
function Suggestions({ settings, draft, current }: SectionProps) {
  const [dismissed, setDismissed] = useState<string[]>([]);
  const dismiss = (id: string) => {
    setDismissed((ids) => [...ids, id]);
  };
  return (
    <SuggestionsStrip
      items={suggest(draft, dismissed).filter(({ section }) => section === current.name)}
      onApply={({ id, fix }) => {
        for (const [path, value] of fix?.set ?? []) settings.change(path, value);
        dismiss(id);
      }}
      onDismiss={dismiss}
    />
  );
}

/** The presets, with the way back to the defaults under them. */
function PresetsSection({ settings, draft, saved }: SectionProps) {
  return (
    <>
      <PresetsPanel fields={settings.fields} saved={saved} draft={draft} onMerge={settings.merge} />
      <div className={styles.reset}>
        <ConfirmButton
          label={copy.resetAll}
          confirmLabel={copy.confirmResetAll}
          onConfirm={() => void settings.resetAll()}
        />
      </div>
    </>
  );
}

interface EditorSectionProps extends SectionProps {
  filter: SettingsFilter;
  queues: CrawlStatus["queues"];
  order: string[];
  help: Record<string, string>;
  onOpenSection: (name: string) => void;
}

/** The rows of the open section, or those a search finds in all of them. */
function EditorSection({
  settings,
  current,
  filter,
  queues,
  order,
  help,
  onOpenSection,
  ...values
}: EditorSectionProps) {
  const { change } = settings;
  return (
    <SettingsEditor
      {...values}
      {...filter}
      fields={settings.fields}
      errors={settings.errors}
      onChange={change}
      onResetSection={settings.resetSection}
      onOpenSection={onOpenSection}
      groups={SECTION_GROUPS}
      sectionExtras={sectionExtras({ defaults: values.defaults, queues, onChange: change, onOpenSection })}
      fieldExtras={fieldExtras(change)}
      hiddenPaths={HIDDEN_PATHS}
      section={current.name}
      sectionOrder={order}
      sectionHelp={help}
    />
  );
}

/** Why the page cannot be used, or not fully. */
function LoadState({ settings: { schema, gaps, loadError, reload } }: { settings: SettingsDraft }) {
  if (loadError) {
    return (
      <div role="alert">
        <p className={styles.problem}>{copy.loadFailed(failureText(loadError))}</p>
        <Button onClick={reload}>{copy.retry}</Button>
      </div>
    );
  }
  if (!schema) return <p className={styles.message}>{copy.loading}</p>;
  if (gaps.length === 0) return null;
  return (
    <p role="alert" className={styles.problem}>
      {copy.olderServer(gaps)}
    </p>
  );
}

function ConfigPageContent() {
  const settings = useSettingsDraft();
  const { schema, fields, draft, saved, defaults, status, undo } = settings;
  const [filter, setFilter] = useState<SettingsFilter>({ query: "", showAdvanced: false });
  const crawl = useCrawlStatus();
  const isRunning = crawl?.running ?? false;
  const { path, navigate } = useRoute();
  const { order, help, entries, current } = useConfigSections(schema, fields, path.split("/")[2]);

  const { query } = filter;
  const openSlug = (slug: string) => {
    setFilter({ ...filter, query: "" });
    navigate(`/config/${slug}`);
  };
  const nav = { entries, current, onOpen: openSlug };

  const sectionOf = (values: LoadedDraft) => {
    const section = { ...values, settings, current };
    if (!query && current === START)
      return <GoalGuide draft={values.draft} fields={fields} onChange={settings.change} />;
    if (!query && current === PRESETS) return <PresetsSection {...section} />;
    if (!query && current === KEYS) return <KeysPanel />;
    return (
      <EditorSection
        {...section}
        filter={filter}
        queues={crawl?.queues}
        order={order}
        help={help}
        onOpenSection={(name) => {
          openSlug(sectionSlug(name));
        }}
      />
    );
  };

  return (
    <Page
      title={copy.title}
      lead={copy.lead}
      aside={schema ? <SectionIndex {...nav} searching={Boolean(query)} /> : null}
    >
      <LoadState settings={settings} />
      {draft && saved && defaults ? (
        <>
          <SectionPicker {...nav} />
          <SettingsToolbar
            settings={settings}
            running={isRunning}
            filter={filter}
            onFilter={setFilter}
            matchCount={query ? fields.filter((field) => matches(field, query)).length : 0}
          />
          {isRunning ? <p className={styles.message}>{copy.running}</p> : null}
          {status ? (
            <Notice status={status}>
              {status.ok && undo ? <Button onClick={() => void undo()}>{copy.undo}</Button> : null}
            </Notice>
          ) : null}
          {query ? null : <Suggestions {...{ settings, draft, saved, defaults, current }} />}
          {sectionOf({ draft, saved, defaults })}
        </>
      ) : null}
    </Page>
  );
}

/** The settings page. It carries its own glossary scope, so its words are explained on their own. */
export default function ConfigPage() {
  return (
    <GlossaryScope>
      <ConfigPageContent />
    </GlossaryScope>
  );
}
