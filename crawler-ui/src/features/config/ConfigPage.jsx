import { useEffect, useMemo, useState } from "react";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { Page } from "../common";
import { Button, ConfirmButton } from "../../shared/ui";
import { fetchCrawlStatus } from "../crawl-session";
import PresetsPanel from "./PresetsPanel";
import SuggestionsStrip from "./SuggestionsStrip";
import { suggest } from "./suggestions";
import { SECTION_GROUPS } from "./intentGroups";
import GoalGuide from "./GoalGuide";
import { SectionIndex, SectionPicker } from "./SectionNav";
import SettingsEditor from "./SettingsEditor";
import SettingsToolbar from "./SettingsToolbar";
import { fieldExtras, sectionExtras } from "./sectionExtras";
import KeysPanel from "./KeysPanel";
import { useRoute } from "../../hooks/useRoute";
import { buildSections, groupBySection, matches, sectionSlug } from "./settingsFields";
import GlossaryScope from "./GlossaryScope";
import useSettingsDraft from "./useSettingsDraft";

const theme = getTheme();

const STATUS_POLL_MS = 4000;

// Edited inside StrategyCards (or PromptStudio) instead of as plain rows: the default strategy is chosen
// by its card, so a second dropdown for the same setting would be two controls for one value.
const HIDDEN = [
  "priority.aggressive_weights",
  "priority.balanced_weights",
  "priority.exploration_weights",
  "scoring_cascade.default_priority_strategy",
  "prompts.scoring_system",
  "prompts.scoring_rules",
  "prompts.strategy_contexts",
];

const START = { name: "Start here", slug: "start" };
const PRESETS = { name: "Presets and files", slug: "presets" };
const KEYS = { name: "API keys", slug: "api-keys" };

function ConfigPageContent() {
  const settings = useSettingsDraft();
  const { schema, fields, gaps, saved, defaults, draft, errors, status, dirty, change } = settings;
  const [dismissed, setDismissed] = useState([]);
  const [query, setQuery] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const { data: crawl, refetch: refetchCrawl } = useApiResource("status", fetchCrawlStatus);
  const running = Boolean(crawl?.running);
  const queues = crawl?.queues ?? null;
  const { path, navigate } = useRoute();
  const wanted = path.split("/")[2];

  useEffect(() => {
    const id = setInterval(refetchCrawl, STATUS_POLL_MS);
    return () => clearInterval(id);
  }, [refetchCrawl]);

  // How many rows a search finds, announced as it is typed (WCAG 4.1.3).
  const searchCount = useMemo(
    () => (query ? fields.filter((f) => matches(f, query) && (showAdvanced || !f.advanced || query)).length : 0),
    [fields, query, showAdvanced],
  );

  const guide = useMemo(() => (schema ? buildSections(schema) : []), [schema]);
  const order = useMemo(() => guide.map((g) => g.name), [guide]);
  const help = useMemo(() => Object.fromEntries(guide.map((g) => [g.name, g.help])), [guide]);
  // Every section with a setting is listed, so a section that is all advanced is named, with the reason
  // it is empty, rather than missing from the nav.
  const sections = useMemo(() => groupBySection(fields, order).map(([s]) => s), [fields, order]);
  const entries = useMemo(
    () => [START, ...sections.map((name) => ({ name, slug: sectionSlug(name) })), PRESETS, KEYS],
    [sections],
  );
  const current = entries.find((e) => e.slug === wanted) ?? entries[0];
  const openSlug = (slug) => {
    setQuery("");
    navigate(`/config/${slug}`);
  };
  const openSection = (name) => openSlug(sectionSlug(name));

  return (
    <Page
      title="Configuration"
      lead="Every setting the crawler reads. Changes save to the backend and apply from the next crawl. Settings marked live can also change a crawl in progress."
      aside={
        sections.length > 0 ? (
          <SectionIndex entries={entries} current={current} searching={Boolean(query)} onOpen={openSlug} />
        ) : null
      }
    >
      {settings.loadError && (
        <div role="alert" style={{ maxWidth: "60ch" }}>
          <p style={{ fontSize: 14, color: theme.colors.accent.red, marginBottom: 12 }}>
            Could not load the configuration. The control API did not answer ({settings.loadError.message}). Start it
            with make dev-backend, then try again.
          </p>
          <Button onClick={settings.reload}>Try again</Button>
        </div>
      )}
      {!settings.loadError && !schema && (
        <p style={{ fontSize: 14, color: theme.colors.text.muted }}>Loading configuration…</p>
      )}
      {gaps.length > 0 && (
        <p role="alert" style={{ fontSize: 14, color: theme.colors.accent.red, maxWidth: "62ch", margin: "0 0 12px" }}>
          The API server is older than this page and is missing {gaps.join(", ")}. Restart it (make dev-backend) and
          reload; until then some controls and explanations are missing.
        </p>
      )}
      {schema && draft && (
        <>
          <SectionPicker entries={entries} current={current} onOpen={openSlug} />
          <SettingsToolbar
            settings={settings}
            running={running}
            query={query}
            onQuery={setQuery}
            matchCount={searchCount}
            showAdvanced={showAdvanced}
            onToggleAdvanced={() => setShowAdvanced((v) => !v)}
          />
          {running && (
            <p style={{ fontSize: 13, color: theme.colors.text.secondary, margin: "8px 0 0", maxWidth: "62ch" }}>
              A crawl is running. Settings marked live can be applied to it now with Apply live; the rest apply from the
              next crawl.
            </p>
          )}
          {status && (
            <p
              role="status"
              style={{
                fontSize: 13,
                margin: "8px 0",
                color: status.ok ? theme.colors.text.secondary : theme.colors.accent.red,
              }}
            >
              {status.text} {status.ok && settings.undo && <Button onClick={settings.undo}>Undo</Button>}
            </p>
          )}
          {!query && (
            <SuggestionsStrip
              items={suggest(draft, dismissed).filter((s) => s.section === current.name)}
              onApply={(s) => {
                s.fix.set.forEach(([p, v]) => change(p, v));
                setDismissed((d) => [...d, s.id]);
              }}
              onDismiss={(id) => setDismissed((d) => [...d, id])}
            />
          )}
          {current.slug === START.slug && !query && <GoalGuide draft={draft} fields={fields} onChange={change} />}
          {(query || (current.slug !== START.slug && current.slug !== PRESETS.slug && current.slug !== KEYS.slug)) && (
            <SettingsEditor
              fields={fields}
              draft={draft}
              defaults={defaults}
              saved={saved}
              onChange={change}
              errors={errors}
              query={query}
              showAdvanced={showAdvanced}
              groups={SECTION_GROUPS}
              onResetSection={settings.resetSection}
              sectionExtras={sectionExtras({ defaults, queues, onChange: change, onOpenSection: openSection })}
              fieldExtras={fieldExtras({ onChange: change })}
              hiddenPaths={HIDDEN}
              section={current.name}
              sectionOrder={order}
              sectionHelp={help}
              onOpenSection={openSection}
            />
          )}
          {!query && current.slug === PRESETS.slug && (
            <PresetsPanel dirty={dirty} fields={fields} saved={saved} draft={draft} onMerge={settings.merge} />
          )}
          {!query && current.slug === KEYS.slug && <KeysPanel />}
          {!query && current.slug === PRESETS.slug && (
            <div style={{ marginTop: 40 }}>
              <ConfirmButton
                label="Reset every setting to defaults"
                confirmLabel="Confirm: reset every setting"
                onConfirm={settings.resetAll}
              />
            </div>
          )}
        </>
      )}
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
