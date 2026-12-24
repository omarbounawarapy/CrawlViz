import { useEffect, useMemo, useState } from "react";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { RunSettingsInUse } from "./RunSettingsInUse";
import { Button, Select, TextInput } from "../common";
import { Chip } from "../../shared/ui";
import {
  SettingsEditor,
  buildFields,
  buildPatch,
  buildSections,
  loadSettings,
  presetChanges,
  sectionSlug,
  setIn,
  shown,
  withPatch,
} from "../config";

const theme = getTheme();
const { text } = theme.colors;

const DEFAULT_STRATEGY_PATH = "scoring_cascade.default_priority_strategy";
const THIS_RUN = {
  label: "this run",
  hint: (saved) => `Set for this run only. It wins over the saved value: ${saved}.`,
};

/**
 * Settings for one run only. Starts from the saved settings; whatever is
 * changed here is sent as `overrides` with the run and never saved.
 * Reports the patch (or {} ) through `onPatch`. `initial` is a patch to begin with, such as the settings
 * of an earlier run; the panel then opens by itself and shows what it changes. `blueprintStrategy` is
 * the priority strategy the blueprint names, which wins over the one in the settings.
 */
export default function RunOverrides({ onPatch, disabled, initial = null, blueprintStrategy = null }) {
  const [open, setOpen] = useState(initial !== null);
  const { data, error, refetch } = useApiResource("settings", loadSettings);
  const { schema, saved, defaults } = data ?? {};
  const [edited, setEdited] = useState(null);
  const start = useMemo(() => (saved && initial ? withPatch(saved, initial) : saved), [saved, initial]);
  const draft = edited ?? start;
  const [query, setQuery] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [section, setSection] = useState("");

  const toggle = () => setOpen((shownNow) => !shownNow);

  const fields = useMemo(() => (schema ? buildFields(schema) : []), [schema]);
  const patch = useMemo(() => (draft && saved ? buildPatch(fields, draft, saved) : {}), [fields, draft, saved]);
  useEffect(() => {
    // Until the settings are there to compare with, what the run begins with still holds.
    onPatch(saved ? patch : (initial ?? {}));
  }, [patch, onPatch, saved, initial]);
  const notes = blueprintStrategy
    ? { [DEFAULT_STRATEGY_PATH]: `The blueprint chooses "${blueprintStrategy}", which wins over this setting.` }
    : undefined;
  const count = Object.keys(fields.length ? flat(patch) : {}).length;
  // What "Clear overrides" will put back: every leaf the draft holds differently from the saved settings.
  const overridden = useMemo(() => (draft && saved ? presetChanges(draft, saved) : []), [draft, saved]);
  const sections = useMemo(() => (schema ? buildSections(schema).map((s) => s.name) : []), [schema]);

  return (
    <section aria-label="Settings for this run" style={{ marginTop: 20 }}>
      <Button variant="quiet" aria-expanded={open} disabled={disabled} onClick={toggle}>
        {open ? "Hide" : "Override"} settings for this run{count > 0 ? ` (${count} changed)` : ""}
      </Button>
      {draft && <RunSettingsInUse draft={draft} saved={saved} defaults={defaults} fields={fields} />}
      {open && (
        <div style={{ borderTop: `1px solid ${theme.colors.rowBorder}`, marginTop: 8, paddingTop: 8 }}>
          <p style={{ fontSize: 13, color: theme.colors.text.muted, maxWidth: "60ch" }}>
            Changes here apply to this run only. Edit the saved defaults on the Configuration page.
          </p>
          {error && (
            <div role="alert">
              <p style={{ color: theme.colors.accent.red, fontSize: 14 }}>
                The settings could not be loaded: {error.message}
              </p>
              <Button onClick={refetch}>Try again</Button>
            </div>
          )}
          {draft && (
            <>
              <div style={{ display: "flex", gap: 10, margin: "8px 0", alignItems: "center", flexWrap: "wrap" }}>
                <label htmlFor="run-settings-search" style={{ fontSize: 13, fontWeight: 600 }}>
                  Search run settings
                </label>
                <TextInput
                  id="run-settings-search"
                  type="search"
                  placeholder="e.g. workers"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  style={{ width: "min(220px, 100%)" }}
                />
                <label htmlFor="run-settings-section" style={{ fontSize: 13, fontWeight: 600 }}>
                  Section
                </label>
                <Select
                  id="run-settings-section"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  style={{ width: "min(200px, 100%)" }}
                >
                  <option value="">All sections</option>
                  {sections.map((name) => (
                    <option key={sectionSlug(name)} value={name}>
                      {name}
                    </option>
                  ))}
                </Select>
                <Chip pressed={advanced} onClick={() => setAdvanced((v) => !v)}>
                  Advanced
                </Chip>
                <Button variant="quiet" disabled={overridden.length === 0} onClick={() => setEdited(saved)}>
                  Clear overrides
                </Button>
              </div>
              {overridden.length > 0 && (
                <div style={{ fontSize: 13, color: text.secondary, margin: "0 0 8px" }}>
                  <div>
                    {overridden.length} setting{overridden.length === 1 ? "" : "s"} overridden for this run. Clearing
                    puts these back:
                  </div>
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18, display: "flex", flexDirection: "column", gap: 2 }}>
                    {overridden.map((c) => (
                      <li key={c.path} style={{ wordBreak: "break-word" }}>
                        {c.label}: {shown(c.to)} → {shown(c.from)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <SettingsEditor
                fields={fields}
                draft={draft}
                defaults={defaults}
                saved={saved}
                onChange={(path, v) => setEdited((current) => setIn(current ?? start, path, v))}
                query={query}
                showAdvanced={advanced}
                section={section || undefined}
                sectionOrder={sections}
                changedWords={THIS_RUN}
                notes={notes}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}

function flat(obj, prefix = "") {
  return Object.entries(obj).reduce((acc, [k, v]) => {
    const p = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) Object.assign(acc, flat(v, p));
    else acc[p] = v;
    return acc;
  }, {});
}
