import { useEffect, useMemo, useState } from "react";
import { useApiResource } from "../../shared/api";
import { buildFields, buildPatch, buildSections, loadSettings, presetChanges, setIn, withPatch } from "../config";

type Settings = Record<string, unknown>;

/**
 * The saved settings with the changes for one run on top. `initial` is a patch to begin with, such
 * as the settings of an earlier run. `onPatch` hears every change as a patch to the saved settings;
 * it has to be the same function from one render to the next.
 */
export function useRunSettingsDraft(initial: Settings | null, onPatch: (patch: Settings) => void) {
  const { data, error, refetch } = useApiResource("settings", loadSettings);
  const [edited, setEdited] = useState<Settings | null>(null);

  const saved = data?.saved;
  const start = useMemo(() => (saved && initial ? withPatch(saved, initial) : saved), [saved, initial]);
  const draft = edited ?? start;
  const fields = useMemo(() => (data ? buildFields(data.schema) : []), [data]);
  const sections = useMemo(() => (data ? buildSections(data.schema).map(({ name }) => name) : []), [data]);

  const patch = useMemo(() => (draft && saved ? buildPatch(fields, draft, saved) : null), [fields, draft, saved]);
  useEffect(() => {
    // Until the settings are there to compare with, what the run begins with still holds.
    onPatch(patch ?? initial ?? {});
  }, [patch, onPatch, initial]);

  return {
    error,
    reload: refetch,
    loaded: data && draft ? { saved: data.saved, defaults: data.defaults, draft, fields, sections } : null,
    /** Every setting this run changes, and so what `clear` puts back. */
    overridden: useMemo(() => (draft && saved ? presetChanges(draft, saved, fields) : []), [draft, saved, fields]),
    change: (path: string, value: unknown) => {
      setEdited((current) => setIn(current ?? start, path, value));
    },
    clear: () => {
      setEdited(saved ?? null);
    },
  };
}
