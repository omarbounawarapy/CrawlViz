import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { isAbortError, useApiResource } from "../../shared/api";
import { fetchTemplates, fetchTemplate, createTemplate, updateTemplate, deleteTemplate } from "./api";
import { DEFAULT_BLUEPRINT, validateBlueprint, blueprintToForm, formToBlueprint } from "./blueprintModel";

const pretty = (bp) => JSON.stringify(bp, null, 2);

const nameOf = (n) => (n.endsWith(".json") ? n : `${n}.json`);

/**
 * The saved blueprints and the one being edited: its form and JSON views, validation errors,
 * unsaved changes, and opening, creating, saving and deleting.
 */
export default function useBlueprintEditor() {
  const { data: list, error: listError, refetch: reloadList } = useApiResource("templates", fetchTemplates);
  const templates = list?.templates ?? [];
  const [selected, setSelected] = useState(null); // filename
  const [mode, setMode] = useState("idle"); // idle | edit | new
  const [tab, setTab] = useState("form"); // form | json
  const [newName, setNewName] = useState("");
  const [status, setStatus] = useState(null); // { ok, msg }
  const [errors, setErrors] = useState([]); // [{ id, message }]
  const [form, setForm] = useState(() => blueprintToForm(null));
  const [editorText, setEditorText] = useState(() => pretty(DEFAULT_BLUEPRINT));
  const [baseline, setBaseline] = useState(() => pretty(DEFAULT_BLUEPRINT));
  const [pending, setPending] = useState(null); // action waiting on "discard changes?"
  const [step, setStep] = useState("about");

  const current = useCallback(() => {
    if (tab === "form") return { ok: true, bp: formToBlueprint(form) };
    try {
      return { ok: true, bp: JSON.parse(editorText) };
    } catch (e) {
      return { ok: false, bp: null, msg: e.message };
    }
  }, [tab, form, editorText]);

  const dirty = useMemo(() => {
    if (mode === "idle") return false;
    const c = current();
    return mode === "new" ? true : !c.ok || pretty(c.bp) !== baseline;
  }, [mode, current, baseline]);

  const errorFor = useCallback((id) => errors.find((e) => e.id === id)?.message, [errors]);

  // The blueprint being opened. A newer choice cancels it, so a slow answer cannot replace that choice.
  const openRequest = useRef(null);
  useEffect(() => () => openRequest.current?.abort(), []);

  const openTemplate = async (name) => {
    openRequest.current?.abort();
    const request = new AbortController();
    openRequest.current = request;
    try {
      const data = await fetchTemplate(name, request.signal);
      if (request.signal.aborted) return;
      const opened = blueprintToForm(data.content ?? data);
      // As the form would write it, so that opening a blueprint is not a change to it.
      const bp = formToBlueprint(opened);
      setSelected(name);
      setForm(opened);
      setEditorText(pretty(bp));
      setBaseline(pretty(bp));
      setMode("edit");
      setTab("form");
      setStep("about");
      setStatus(null);
      setErrors([]);
    } catch (e) {
      if (request.signal.aborted || isAbortError(e)) return;
      setStatus({ ok: false, msg: e.message });
    }
  };

  const startNew = () => {
    openRequest.current?.abort();
    setSelected(null);
    setNewName("");
    setForm(blueprintToForm(null));
    setEditorText(pretty(DEFAULT_BLUEPRINT));
    setBaseline(pretty(DEFAULT_BLUEPRINT));
    setMode("new");
    setTab("form");
    setStep("about");
    setStatus(null);
    setErrors([]);
  };

  // Leaving with unsaved edits asks first, inline.
  const guarded = (action) => (dirty ? setPending(() => action) : action());

  const switchTab = (next) => {
    if (next === tab) return;
    if (tab === "form") {
      setEditorText(pretty(formToBlueprint(form)));
    } else {
      try {
        const next = blueprintToForm(JSON.parse(editorText));
        setForm(next);
        if (!dirty) setBaseline(pretty(formToBlueprint(next)));
      } catch (e) {
        setStatus({ ok: false, msg: `The JSON is not valid (${e.message}). Fix it before switching to the form.` });
        return;
      }
    }
    setStatus(null);
    setTab(next);
  };

  const save = async () => {
    const { ok, bp, msg } = current();
    if (!ok) {
      setStatus({ ok: false, msg: `The JSON is not valid (${msg}).` });
      return;
    }
    const errs = validateBlueprint(bp);
    if (mode === "new" && !newName.trim())
      errs.unshift({ id: "bp-file-name", message: "Give the blueprint a file name." });
    if (errs.length) {
      setErrors(errs);
      setStatus(null);
      return;
    }
    setErrors([]);
    try {
      if (mode === "new") {
        const name = nameOf(newName.trim());
        await createTemplate(name, bp);
        reloadList();
        setSelected(name);
        setMode("edit");
        setBaseline(pretty(bp));
        setStatus({ ok: true, msg: "Created" });
      } else {
        await updateTemplate(selected, bp);
        setBaseline(pretty(bp));
        setStatus({ ok: true, msg: "Saved" });
      }
    } catch (e) {
      setStatus({ ok: false, msg: e.message });
    }
  };

  // Cmd/Ctrl+S saves.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && mode !== "idle") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ConfirmButton asks for the second press, with no timer to race (WCAG 2.2.1, 3.3.4).
  const remove = async () => {
    try {
      await deleteTemplate(selected);
      setSelected(null);
      setMode("idle");
      setForm(blueprintToForm(null));
      setEditorText(pretty(DEFAULT_BLUEPRINT));
      reloadList();
      setStatus({ ok: true, msg: "Deleted" });
    } catch (e) {
      setStatus({ ok: false, msg: e.message });
    }
  };

  return {
    templates,
    listError,
    reloadList,
    selected,
    mode,
    tab,
    switchTab,
    newName,
    setNewName,
    status,
    errors,
    errorFor,
    form,
    setForm,
    editorText,
    setEditorText,
    dirty,
    pending,
    setPending,
    guarded,
    openTemplate,
    startNew,
    save,
    remove,
    step,
    setStep,
  };
}
