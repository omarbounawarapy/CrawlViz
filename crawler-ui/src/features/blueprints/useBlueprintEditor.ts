import { useEffect, useEffectEvent, useRef, useState } from "react";
import { failureText, isAbortError, useApiMutation, useApiResource } from "../../shared/api";
import { createKeptEdits } from "../../shared/lib";
import { createTemplate, deleteTemplate, fetchTemplate, fetchTemplates, updateTemplate } from "./api";
import {
  blueprintOf,
  fileNameOf,
  inTab,
  isDirty,
  newDraft,
  openedDraft,
  problemsIn,
  savedDraft,
  type EditorDraft,
  type EditorTab,
} from "./editorDraft";
import { editorMessages as copy } from "./messages";
import type { BlueprintProblem } from "./validateBlueprint";

const unsavedDraft = createKeptEdits<EditorDraft>();
const keep = (draft: EditorDraft | null) => {
  unsavedDraft.write(draft && isDirty(draft) ? draft : null);
};

export interface EditorStatus {
  ok: boolean;
  text: string;
}

const failure = (reason: unknown): EditorStatus => ({ ok: false, text: failureText(reason) });
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Loads a blueprint. A newer choice cancels it, so a slow answer cannot replace that choice. */
function useLatestTemplate() {
  const latest = useRef<AbortController | null>(null);
  const cancel = () => {
    latest.current?.abort();
  };
  useEffect(() => cancel, []);

  /** The blueprint, or null when another choice was made meanwhile. */
  const load = async (name: string) => {
    cancel();
    const request = new AbortController();
    latest.current = request;
    try {
      const reply = await fetchTemplate(name, request.signal);
      return request.signal.aborted ? null : (reply.content ?? reply);
    } catch (error: unknown) {
      if (request.signal.aborted || isAbortError(error)) return null;
      throw error;
    }
  };
  return { load, cancel };
}

/** Cmd/Ctrl+S saves; null leaves the browser's own shortcut alone. */
function useSaveShortcut(save: (() => void) | null) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (save === null || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") return;
    event.preventDefault();
    save();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      onKey(event);
    };
    window.addEventListener("keydown", listener);
    return () => {
      window.removeEventListener("keydown", listener);
    };
  }, []);
}

async function store(draft: EditorDraft) {
  const blueprint = blueprintOf(draft);
  const file = draft.file ?? fileNameOf(draft);
  await (draft.file === null ? createTemplate(file, blueprint) : updateTemplate(file, blueprint));
  return { file, blueprint };
}

/**
 * The saved blueprints and the one being edited: opening, creating, saving and deleting, its
 * validation errors, and the question before unsaved changes are dropped.
 */
export function useBlueprintEditor() {
  const list = useApiResource("templates", fetchTemplates);
  const [draft, setDraft] = useState(unsavedDraft.read);
  const [status, setStatus] = useState<EditorStatus | null>(null);
  const [problems, setProblems] = useState<BlueprintProblem[]>([]);
  // What to do once unsaved changes may be dropped.
  const [waiting, setWaiting] = useState<{ action: () => void } | null>(null);
  const template = useLatestTemplate();
  const saving = useApiMutation(store);
  const dirty = draft !== null && isDirty(draft);

  useEffect(() => {
    keep(draft);
  }, [draft]);

  const show = (next: EditorDraft | null, outcome: EditorStatus | null = null) => {
    setDraft(next);
    setStatus(outcome);
    setProblems([]);
  };
  const edit = (patch: Partial<EditorDraft>) => {
    setDraft((now) => now && { ...now, ...patch });
  };
  const guarded = (action: () => void) => {
    if (dirty) setWaiting({ action });
    else action();
  };

  const open = async (name: string) => {
    try {
      const blueprint = await template.load(name);
      if (blueprint !== null) show(openedDraft(name, blueprint));
    } catch (error: unknown) {
      setStatus(failure(error));
    }
  };
  const startNew = () => {
    template.cancel();
    show(newDraft());
  };

  const switchTab = (tab: EditorTab) => {
    if (draft === null) return;
    try {
      setDraft(inTab(draft, tab));
      setStatus(null);
    } catch (error: unknown) {
      setStatus({ ok: false, text: copy.invalidJsonForForm(reasonOf(error)) });
    }
  };

  /** Whether the draft can be saved; what is wrong is shown. */
  const check = (candidate: EditorDraft) => {
    try {
      const found = problemsIn(candidate);
      setProblems(found);
      setStatus(null);
      return found.length === 0;
    } catch (error: unknown) {
      setStatus({ ok: false, text: copy.invalidJson(reasonOf(error)) });
      return false;
    }
  };
  const save = async () => {
    if (draft === null || saving.pending || !check(draft)) return;
    try {
      const { file, blueprint } = await saving.mutate(draft);
      // Another blueprint may have been opened meanwhile, or another page.
      const afterSave = (now: EditorDraft | null) =>
        now?.file === draft.file ? savedDraft(now, file, blueprint) : now;
      setDraft(afterSave);
      keep(afterSave(unsavedDraft.read()));
      setStatus({ ok: true, text: draft.file === null ? copy.created : copy.saved });
      if (draft.file === null) list.refetch();
    } catch (error: unknown) {
      setStatus(failure(error));
    }
  };
  useSaveShortcut(draft && (() => void save()));

  const remove = async () => {
    if (draft?.file == null) return;
    try {
      await deleteTemplate(draft.file);
      show(null, { ok: true, text: copy.deleted });
      list.refetch();
    } catch (error: unknown) {
      setStatus(failure(error));
    }
  };

  return {
    /** Undefined until the list has loaded. */
    templates: list.data?.templates,
    listError: list.error,
    reloadList: list.refetch,
    draft,
    dirty,
    edit,
    status,
    problems,
    errorFor: (id: string) => problems.find((problem) => problem.id === id)?.message,
    /** Set while the reader is asked whether to drop unsaved changes. */
    discarding: waiting && {
      confirm: () => {
        setWaiting(null);
        waiting.action();
      },
      cancel: () => {
        setWaiting(null);
      },
    },
    open: (name: string) => {
      guarded(() => void open(name));
    },
    startNew: () => {
      guarded(startNew);
    },
    switchTab,
    save: () => void save(),
    saving: saving.pending,
    remove: () => void remove(),
  };
}

export type BlueprintEditor = ReturnType<typeof useBlueprintEditor>;
