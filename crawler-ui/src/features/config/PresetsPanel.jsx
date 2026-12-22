import { useRef, useState } from "react";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { Button, ConfirmButton, Field, TextInput, SectionTitle } from "../common";
import {
  applyPreset,
  deletePreset,
  exportConfig,
  fetchConfig,
  fetchConfigDefaults,
  fetchPresets,
  replaceConfig,
  savePreset,
  validateConfig,
} from "./api";
import { changesMarkdown, presetChanges } from "./presetModel";

const theme = getTheme();
const NO_PRESETS = { builtin: {}, descriptions: {}, user: {} };

/** Named presets plus JSON import/export of the stored settings. Applying a
 *  preset or an import replaces the stored settings; `onChanged` hands the
 *  new effective config back to the page. */
export default function PresetsPanel({ onChanged, dirty, fields = [] }) {
  const {
    data: presets = NO_PRESETS,
    error: presetsError,
    refetch: reloadPresets,
  } = useApiResource("presets", fetchPresets);
  const { data: current = null, error: currentError, refetch: reloadCurrent } = useApiResource("settings", fetchConfig);
  const [open, setOpen] = useState(null);
  const [name, setName] = useState("");
  const [outcome, setOutcome] = useState(null);
  const fileRef = useRef(null);

  const loadError = presetsError ?? currentError;
  const msg = loadError ? { ok: false, text: loadError.message } : outcome;

  const guard = async (fn, okText) => {
    try {
      const out = await fn();
      setOutcome({ ok: true, text: okText });
      return out;
    } catch (e) {
      setOutcome({ ok: false, text: e.message });
      return undefined;
    }
  };

  // The stored settings were replaced: the page and the "What changes" lists follow.
  const replaced = (cfg) => {
    onChanged(cfg);
    reloadCurrent();
  };

  const apply = async (n) => {
    if (dirty && !window.confirm("Applying a preset replaces your stored settings and drops unsaved edits. Continue?"))
      return;
    const cfg = await guard(() => applyPreset(n), `Preset “${n}” applied. It takes effect from the next crawl.`);
    if (cfg) replaced(cfg);
  };

  const save = async () => {
    const n = name.trim();
    if (!n) return;
    if (await guard(() => savePreset(n), `Saved the stored settings as “${n}”.`)) {
      setName("");
      reloadPresets();
    }
  };

  const remove = async (n) => {
    if (await guard(() => deletePreset(n), `Preset “${n}” deleted.`)) reloadPresets();
  };

  const download = async () => {
    const stored = await guard(() => exportConfig(), "Exported the stored settings.");
    if (!stored) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(stored, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "crawlviz-settings.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadChanges = async () => {
    const out = await guard(async () => {
      const [effective, defaults] = await Promise.all([fetchConfig(), fetchConfigDefaults()]);
      return changesMarkdown(effective, defaults, `Exported ${new Date().toISOString().slice(0, 10)}`, fields);
    }, "Exported the changes from defaults.");
    if (!out) return;
    const url = URL.createObjectURL(new Blob([out], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "crawlviz-settings-changes.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  const upload = async (file) => {
    if (!file) return;
    let values;
    try {
      values = JSON.parse(await file.text());
    } catch {
      setOutcome({ ok: false, text: "That file is not valid JSON." });
      return;
    }
    const check = await guard(() => validateConfig(values), "");
    if (!check) return;
    if (!check.valid) {
      setOutcome({ ok: false, text: check.errors.map((e) => `${e.path}: ${e.message}`).join("; ") });
      return;
    }
    if (dirty && !window.confirm("Importing replaces your stored settings and drops unsaved edits. Continue?")) return;
    const cfg = await guard(() => replaceConfig(values), `Imported ${file.name}.`);
    if (cfg) replaced(cfg);
  };

  // A built-in preset is listed under the name its goal card uses; a saved preset keeps its own.
  const nameOf = (n) => presets.labels?.[n] ?? n;
  const row = {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    padding: "6px 0",
    borderBottom: `1px solid ${theme.colors.rowBorder}`,
  };
  const group = (title, list, deletable) =>
    Object.keys(list).length > 0 && (
      <div style={{ marginBottom: 12 }}>
        <h3 style={{ fontSize: 13, fontWeight: 400, color: theme.colors.text.muted, margin: "0 0 4px" }}>{title}</h3>
        {Object.keys(list).map((n) => (
          <div key={n} style={row}>
            <span style={{ flex: 1, fontSize: 14 }}>
              {nameOf(n)}
              {presets.descriptions?.[n] && (
                <span style={{ display: "block", fontSize: 13, color: theme.colors.text.secondary }}>
                  {presets.descriptions[n]}
                </span>
              )}
            </span>
            {/* Names start with the visible words, so speech input can say what is on screen (WCAG 2.5.3). */}
            <Button
              variant="quiet"
              aria-expanded={open === n}
              onClick={() => setOpen(open === n ? null : n)}
              aria-label={`What changes in preset ${nameOf(n)}`}
            >
              What changes
            </Button>
            <Button onClick={() => apply(n)} aria-label={`Apply preset ${nameOf(n)}`}>
              Apply
            </Button>
            {deletable && (
              <ConfirmButton
                label="Delete"
                confirmLabel="Confirm delete"
                aria-label={`Delete preset ${nameOf(n)}`}
                onConfirm={() => remove(n)}
              />
            )}
            {open === n && (
              <ul
                aria-label={`Changes made by ${nameOf(n)}`}
                style={{ flexBasis: "100%", margin: "4px 0 0", paddingLeft: 18, fontSize: 13 }}
              >
                {(() => {
                  const changes = presetChanges(list[n], current, fields);
                  if (changes.length === 0) return <li>Nothing: your settings already match this preset.</li>;
                  return changes.map((c) => (
                    <li key={c.path}>
                      {c.label}: {c.fromText} → <strong>{c.toText}</strong>
                    </li>
                  ));
                })()}
              </ul>
            )}
          </div>
        ))}
      </div>
    );

  return (
    <section aria-labelledby="cfg-presets">
      <SectionTitle id="cfg-presets">Presets and files</SectionTitle>
      {group("Built in", presets.builtin, false)}
      {group("Yours", presets.user, true)}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 8 }}>
        <div style={{ width: "min(200px, 100%)" }}>
          <Field label="New preset name">
            <TextInput placeholder="e.g. polite-wiki" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        </div>
        <Button onClick={save} disabled={!name.trim()} style={{ marginBottom: 14 }}>
          Save stored settings as preset
        </Button>
        <span style={{ flex: 1 }} />
        <Button onClick={download}>Export JSON</Button>
        <Button onClick={downloadChanges}>Export changes from defaults (Markdown)</Button>
        <Button onClick={() => fileRef.current?.click()}>Import JSON</Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Import settings file"
          onChange={(e) => {
            upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {msg && msg.text && (
        <p
          role="status"
          style={{ fontSize: 13, marginTop: 8, color: msg.ok ? theme.colors.text.secondary : theme.colors.accent.red }}
        >
          {msg.text}
        </p>
      )}
    </section>
  );
}
