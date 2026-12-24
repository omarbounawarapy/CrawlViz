import { useRef, useState } from "react";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { SectionTitle } from "../common";
import { Button, ConfirmButton, Field, TextInput } from "../../shared/ui";
import {
  deletePreset,
  exportConfig,
  exportPreset,
  fetchConfig,
  fetchConfigDefaults,
  fetchPresets,
  importPresets,
  savePreset,
  validateConfig,
} from "./api";
import { changesMarkdown, presetChanges } from "./presetModel";

const theme = getTheme();
const NO_PRESETS = { builtin: {}, descriptions: {}, user: {} };

function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const downloadJson = (name, value) => downloadFile(name, JSON.stringify(value, null, 2), "application/json");

/**
 * Named presets plus import and export of the settings. A preset or a settings file goes into the
 * draft through `onMerge` and changes only the fields it names; nothing is stored until the page's
 * Save. `saved` and `draft` are the stored settings and the ones on screen.
 */
export default function PresetsPanel({ onMerge, dirty, saved, draft, fields = [] }) {
  const {
    data: presets = NO_PRESETS,
    error: loadError,
    refetch: reloadPresets,
  } = useApiResource("presets", fetchPresets);
  const [open, setOpen] = useState(null);
  const [name, setName] = useState("");
  const [outcome, setOutcome] = useState(null);
  const fileRef = useRef(null);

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

  const merge = (values, source) => {
    const count = presetChanges(values, draft, fields).length;
    if (count > 0) onMerge(values);
    const text =
      count > 0
        ? `${source} is in your draft. Check the changes below, then save them.`
        : `${source} changes nothing: your settings already match it.`;
    setOutcome({ ok: true, text });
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
    if (stored) downloadJson("crawlviz-settings.json", stored);
  };

  const downloadPreset = async (n) => {
    const file = await guard(() => exportPreset(n), `Exported the preset “${n}”.`);
    if (file) downloadJson(`crawlviz-preset-${n}.json`, file);
  };

  const downloadChanges = async () => {
    const out = await guard(async () => {
      const [effective, defaults] = await Promise.all([fetchConfig(), fetchConfigDefaults()]);
      return changesMarkdown(effective, defaults, `Exported ${new Date().toISOString().slice(0, 10)}`, fields);
    }, "Exported the changes from defaults.");
    if (out) downloadFile("crawlviz-settings-changes.md", out, "text/markdown");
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
    if (values?.presets) {
      const added = await guard(() => importPresets(values), "");
      if (!added) return;
      reloadPresets();
      setOutcome({ ok: true, text: `Added to your presets: ${added.imported.join(", ")}.` });
      return;
    }
    const check = await guard(() => validateConfig(values), "");
    if (!check) return;
    if (!check.valid) {
      setOutcome({ ok: false, text: check.errors.map((e) => `${e.path}: ${e.message}`).join("; ") });
      return;
    }
    merge(check.values, file.name);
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
            <Button onClick={() => merge(list[n], `Preset “${nameOf(n)}”`)} aria-label={`Apply preset ${nameOf(n)}`}>
              Apply
            </Button>
            <Button variant="quiet" onClick={() => downloadPreset(n)} aria-label={`Export preset ${nameOf(n)}`}>
              Export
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
              <ChangeList
                label={`Changes made by ${nameOf(n)}`}
                changes={presetChanges(list[n], draft, fields)}
                none="Nothing: your settings already match this preset."
              />
            )}
          </div>
        ))}
      </div>
    );

  const unsaved = dirty ? presetChanges(draft, saved, fields) : [];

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
        <Button onClick={save} disabled={!name.trim()} style={{ marginBlockEnd: "var(--space-md)" }}>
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
      {unsaved.length > 0 && (
        <>
          <h3 style={{ fontSize: 14, margin: "16px 0 0" }}>Not saved yet</h3>
          <ChangeList label="Changes not saved yet" changes={unsaved} />
        </>
      )}
    </section>
  );
}

/** What would change, one setting a line: the value now and the value after. */
function ChangeList({ label, changes, none }) {
  return (
    <ul aria-label={label} style={{ flexBasis: "100%", margin: "4px 0 0", paddingLeft: 18, fontSize: 13 }}>
      {changes.length === 0 && <li>{none}</li>}
      {changes.map((c) => (
        <li key={c.path}>
          {c.label}: {c.fromText} → <strong>{c.toText}</strong>
        </li>
      ))}
    </ul>
  );
}
