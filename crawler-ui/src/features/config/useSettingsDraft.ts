import { useEffect, useMemo, useState } from "react";
import { ApiError, useApiResource } from "../../shared/api";
import { createKeptEdits } from "../../shared/lib";
import { patchLiveConfig, resetConfig, saveConfig } from "./api";
import { primeGlossary } from "./glossary";
import { loadSettings } from "./loadSettings";
import { draftMessages as copy } from "./messages";
import { buildFields, changedSections, errorsByField, schemaGaps, validateField } from "./settingsFields";
import type { SettingField } from "./settingsFields";
import { buildPatch, getIn, isEmptyPatch, livePatch, setIn, withPatch } from "./settingsValues";
import type { SettingsValues } from "./settingsValues";

/** What the last action did, for the save bar. */
export interface DraftStatus {
  ok: boolean;
  text: string;
}

const loadWithGlossary = async (signal: AbortSignal) => {
  const settings = await loadSettings(signal);
  primeGlossary(settings.schema.ui_glossary);
  return settings;
};

/** The changed settings only, so that they can be laid over what is stored by the time the reader is back. */
const unsavedPatch = createKeptEdits<SettingsValues>();

/** The settings as stored, and the edits on top of them. */
function useStoredAndDraft() {
  const { data, error: loadError, refetch: reload } = useApiResource("settings", loadWithGlossary);
  const [stored, setStored] = useState<SettingsValues | null>(null); // what the last save or reset answered
  const [edited, setEdited] = useState<SettingsValues | null>(null); // null until something is edited
  const [restored, setRestored] = useState(unsavedPatch.read); // edits from before another page was opened
  const [before, setBefore] = useState<SettingsValues | null>(null); // what the last save replaced, for its undo
  const schema = data?.schema ?? null;
  const saved = stored ?? data?.saved ?? null;
  const draft = useMemo(
    () => edited ?? (saved && restored ? withPatch(saved, restored) : saved),
    [edited, saved, restored],
  );
  const fields = useMemo(() => (schema ? buildFields(schema) : []), [schema]);
  const patch = useMemo(() => (draft && saved ? buildPatch(fields, draft, saved) : {}), [fields, draft, saved]);

  useEffect(() => {
    if (saved) unsavedPatch.write(isEmptyPatch(patch) ? null : patch);
  }, [saved, patch]);

  const dropEdits = () => {
    setEdited(null);
    setRestored(null);
    unsavedPatch.write(null);
  };

  /** The settings on the server are now `values`: the draft starts over from them. */
  const replaceStored = (values: SettingsValues) => {
    setBefore(saved);
    setStored(values);
    dropEdits();
  };
  return {
    ...{ schema, defaults: data?.defaults ?? null, saved, draft, fields, patch, before, loadError, reload },
    ...{ setEdited, dropEdits, setBefore, replaceStored },
  };
}

const hasInvalid = (fields: SettingField[], draft: SettingsValues | null) =>
  draft !== null && fields.some((field) => validateField(field, getIn(draft, field.path)) !== null);

/** What an action that failed is shown as: the problems by field, and the message for the save bar. */
function failureOf(fields: SettingField[], failure: unknown) {
  const problems = failure instanceof ApiError ? failure.errors : undefined;
  const text = failure instanceof Error ? failure.message : String(failure);
  return { errors: errorsByField(fields, problems), status: { ok: false, text } };
}

/**
 * The stored settings and the draft edited on top of them: what changed, whether it is valid,
 * and how it is saved, applied to the running crawl, reverted or reset.
 */
export default function useSettingsDraft() {
  const settings = useStoredAndDraft();
  const { schema, defaults, saved, draft, fields, patch, before } = settings;
  const { setEdited, dropEdits, setBefore, replaceStored } = settings;
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [status, setStatus] = useState<DraftStatus | null>(null);
  const [saving, setSaving] = useState(false);

  const gaps = useMemo(() => (schema ? schemaGaps(schema, fields) : []), [schema, fields]);
  const live = useMemo(() => livePatch(fields, patch), [fields, patch]);
  const unsavedIn = useMemo(() => changedSections(fields, patch), [fields, patch]);
  const blocked = useMemo(() => hasInvalid(fields, draft), [fields, draft]);
  const dirty = !isEmptyPatch(patch);

  const setValue = (path: string, value: unknown) => {
    setEdited((current) => setIn(current ?? draft, path, value));
  };

  const change = (path: string, value: unknown) => {
    setValue(path, value);
    setStatus(null);
    setErrors((current) => (current[path] ? { ...current, [path]: undefined } : current));
  };

  /** Put a preset's or a file's values into the draft; the other fields stay as they are. */
  const merge = (values: SettingsValues) => {
    setEdited(withPatch(draft ?? {}, values));
    setStatus(null);
    setErrors({});
  };

  /** Runs an action that stores settings; resolves with whether it worked, and shows what went wrong. */
  const store = async (send: () => Promise<SettingsValues>, done: string) => {
    setSaving(true);
    setStatus(null);
    try {
      replaceStored(await send());
      setErrors({});
      setStatus({ ok: true, text: done });
      return true;
    } catch (failure) {
      const shown = failureOf(fields, failure);
      setErrors(shown.errors);
      setStatus(shown.status);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const canSave = dirty && !blocked && !saving;

  const save = async () => {
    if (canSave) await store(() => saveConfig(patch), copy.saved);
  };

  /** Changes the running crawl first, then stores the whole draft. */
  const applyLive = async () => {
    if (!canSave) return;
    const send = async () => {
      await patchLiveConfig(live);
      return saveConfig(patch);
    };
    await store(send, copy.savedLive);
  };

  /** Put the settings back as they were before the last save or reset. */
  const undo = async () => {
    if (!before || !saved) return;
    if (await store(() => saveConfig(buildPatch(fields, before, saved)), copy.undone)) setBefore(null);
  };

  const resetAll = async () => {
    await store(() => resetConfig(), copy.allReset);
  };

  const revert = () => {
    dropEdits();
    setErrors({});
    setStatus(null);
  };

  /** Drafts only: the section returns to defaults and is saved with the rest. */
  const resetSection = (section: string, sectionFields: SettingField[]) => {
    for (const { path } of sectionFields) setValue(path, getIn(defaults, path));
    setStatus({ ok: true, text: copy.sectionReset(section) });
  };

  return {
    ...{ schema, fields, gaps, saved, defaults, draft, errors, status, saving, dirty, blocked, unsavedIn },
    loadError: settings.loadError,
    reload: settings.reload,
    hasLive: !isEmptyPatch(live),
    ...{ change, merge, save, applyLive, revert, resetSection, resetAll },
    undo: before && !dirty && !saving ? undo : null,
  };
}

export type SettingsDraft = ReturnType<typeof useSettingsDraft>;
