import { useCallback, useEffect, useMemo, useState } from "react";
import { useApiResource } from "../../shared/api";
import { patchLiveConfig, resetConfig, saveConfig } from "./api";
import {
  buildFields,
  buildPatch,
  changedSections,
  errorsByField,
  getIn,
  isEmptyPatch,
  livePatch,
  schemaGaps,
  setIn,
  validateField,
  withPatch,
} from "./configModel";
import { primeGlossary } from "./glossary";
import { loadSettings } from "./loadSettings";

const loadWithGlossary = async (signal) => {
  const settings = await loadSettings(signal);
  primeGlossary(settings.schema.ui_glossary);
  return settings;
};

function clientErrorsOf(fields, draft) {
  const errors = {};
  if (!draft) return errors;
  fields.forEach((field) => {
    const error = validateField(field, getIn(draft, field.path));
    if (error) errors[field.path] = error;
  });
  return errors;
}

/** The browser asks before the page is left with unsaved edits. */
function useLeaveWarning(dirty) {
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

/**
 * The stored settings and the draft edited on top of them: what changed, whether it is valid,
 * and how it is saved, applied to the running crawl, reverted or reset.
 */
export default function useSettingsDraft() {
  const { data, error: loadError, refetch: reload } = useApiResource("settings", loadWithGlossary);
  const [stored, setStored] = useState(null); // what the last save, reset or import answered
  const [edited, setEdited] = useState(null); // null until something is edited
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [before, setBefore] = useState(null); // what the last save replaced, for its undo

  const schema = data?.schema ?? null;
  const defaults = data?.defaults ?? null;
  const saved = stored ?? data?.saved ?? null;
  const draft = edited ?? saved;

  const fields = useMemo(() => (schema ? buildFields(schema) : []), [schema]);
  const gaps = useMemo(() => (schema ? schemaGaps(schema, fields) : []), [schema, fields]);
  const patch = useMemo(() => (draft && saved ? buildPatch(fields, draft, saved) : {}), [fields, draft, saved]);
  const live = useMemo(() => livePatch(fields, patch), [fields, patch]);
  const unsavedIn = useMemo(() => changedSections(fields, patch, []), [fields, patch]);
  const blocked = useMemo(() => Object.keys(clientErrorsOf(fields, draft)).length > 0, [fields, draft]);
  const dirty = !isEmptyPatch(patch);
  useLeaveWarning(dirty);

  const setValue = useCallback((path, value) => setEdited((current) => setIn(current ?? saved, path, value)), [saved]);

  const change = useCallback(
    (path, value) => {
      setValue(path, value);
      setStatus(null);
      setErrors((current) => (current[path] ? { ...current, [path]: undefined } : current));
    },
    [setValue],
  );

  /** Put a preset's or a file's values into the draft; the other fields stay as they are. */
  const merge = (values) => {
    setEdited(withPatch(draft, values));
    setStatus(null);
    setErrors({});
  };

  /** The settings on the server are now `values`: the draft starts over from them. */
  const replaceStored = (values) => {
    setBefore(saved);
    setStored(values);
    setEdited(null);
    setErrors({});
  };

  const showFailure = (e) => {
    setErrors(errorsByField(fields, e.errors));
    setStatus({ ok: false, text: e.message });
  };

  /** Resolves with whether the draft was stored; a failure is shown in the status line. */
  const save = async () => {
    if (!dirty || blocked || saving) return false;
    setSaving(true);
    setStatus(null);
    try {
      replaceStored(await saveConfig(patch));
      setStatus({ ok: true, text: "Saved. New values apply from the next crawl." });
      return true;
    } catch (e) {
      showFailure(e);
      return false;
    } finally {
      setSaving(false);
    }
  };

  /** Put the settings back as they were before the last save or reset. */
  const undo = async () => {
    setSaving(true);
    try {
      const undone = await saveConfig(buildPatch(fields, before, saved));
      replaceStored(undone);
      setBefore(null);
      setStatus({ ok: true, text: "Undone. The saved settings are as they were before." });
    } catch (e) {
      showFailure(e);
    } finally {
      setSaving(false);
    }
  };

  const applyLive = async () => {
    try {
      await patchLiveConfig(live);
      if (await save()) setStatus({ ok: true, text: "Saved and applied to the running crawl." });
    } catch (e) {
      showFailure(e);
    }
  };

  const revert = () => {
    setEdited(null);
    setErrors({});
    setStatus(null);
  };

  /** Drafts only: the section returns to defaults and is saved with the rest. */
  const resetSection = (section, sectionFields) => {
    sectionFields.forEach((field) => setValue(field.path, getIn(defaults, field.path)));
    setStatus({ ok: true, text: `${section} set to defaults. Save to apply.` });
  };

  const resetAll = async () => {
    try {
      replaceStored(await resetConfig());
      setStatus({ ok: true, text: "All settings reset to the built-in defaults." });
    } catch (e) {
      setStatus({ ok: false, text: e.message });
    }
  };

  return {
    schema,
    fields,
    gaps,
    saved,
    defaults,
    draft,
    loadError,
    reload,
    errors,
    status,
    saving,
    dirty,
    blocked,
    hasLive: !isEmptyPatch(live),
    unsavedIn,
    change,
    save,
    applyLive,
    revert,
    resetSection,
    resetAll,
    merge,
    undo: before && !dirty && !saving ? undo : null,
  };
}
