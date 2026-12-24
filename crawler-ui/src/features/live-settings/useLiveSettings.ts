import { useMemo, useState } from "react";
import { ApiError, useApiResource } from "../../shared/api";
import { buildFields, buildPatch, getIn, isEmptyPatch, loadSettings, setIn, validateField, withPatch } from "../config";
import { changeCrawlSettings, fetchCrawlSettings, type SettingsValues } from "./api";
import { liveSettingsMessages as copy } from "./messages";

interface Notice {
  failed: boolean;
  text: string;
}

async function loadCrawlAndSettings(signal?: AbortSignal) {
  const [form, crawl] = await Promise.all([loadSettings(signal), fetchCrawlSettings(signal)]);
  return { form, crawl };
}

/** The settings of the running crawl, the changes being made to them, and sending those. */
export function useLiveSettings() {
  const { data, error, refetch } = useApiResource("live-settings", loadCrawlAndSettings);
  const [applied, setApplied] = useState<SettingsValues | null>(null);
  const [edited, setEdited] = useState<SettingsValues | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [sending, setSending] = useState(false);

  const form = data?.form;
  const crawl = data?.crawl ?? null;
  const fields = useMemo(
    () =>
      form && crawl ? buildFields(form.schema).filter((field) => getIn(crawl.values, field.path) !== undefined) : [],
    [form, crawl],
  );
  const start = useMemo(() => (form && crawl ? withPatch(form.saved, crawl.values) : null), [form, crawl]);
  const current = applied ?? start;
  const draft = edited ?? current;
  const patch = useMemo<SettingsValues>(
    () => (draft && current ? buildPatch(fields, draft, current) : {}),
    [fields, draft, current],
  );
  const invalid = draft !== null && fields.some((field) => validateField(field, getIn(draft, field.path)) !== null);

  const change = (path: string, value: unknown) => {
    setEdited(setIn(draft, path, value));
    setFieldErrors({});
    setNotice(null);
  };

  const apply = async (persist: boolean) => {
    if (!crawl) return;
    setSending(true);
    try {
      await changeCrawlSettings(crawl.crawlId, patch, persist);
      setApplied(draft);
      setEdited(null);
      setNotice({ failed: false, text: persist ? copy.persisted : copy.applied });
    } catch (failure) {
      const field = failure instanceof ApiError ? failure.field : null;
      const reason = failure instanceof Error ? failure.message : String(failure);
      if (field) setFieldErrors({ [field]: reason });
      setNotice({ failed: true, text: copy.failed(reason) });
    } finally {
      setSending(false);
    }
  };

  return {
    loaded: data !== undefined,
    /** What the editor draws; null when no crawl is running. */
    form: form && draft && current ? { fields, draft, current, defaults: form.defaults } : null,
    error,
    refetch,
    fieldErrors,
    notice,
    canApply: !isEmptyPatch(patch) && !invalid && !sending,
    change,
    apply,
  };
}
