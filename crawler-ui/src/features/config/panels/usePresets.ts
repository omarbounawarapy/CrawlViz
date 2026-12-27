import { useState } from "react";
import { failureText, useApiResource } from "../../../shared/api";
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
} from "../api";
import { changesMarkdown, presetChanges } from "../presetModel";
import type { SettingField } from "../settingsFields";
import type { SettingsValues } from "../settingsValues";
import type { DraftStatus } from "../useSettingsDraft";
import { downloadFile, downloadJson } from "./downloadFile";
import { presetMessages as copy } from "./presetMessages";

export interface PresetsContext {
  draft: SettingsValues;
  fields: SettingField[];
  /** Puts values into the draft; only the fields they name change. */
  onMerge: (values: SettingsValues) => void;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The settings or presets a file holds, or what is wrong with it. */
async function readSettingsFile(file: File): Promise<Record<string, unknown>> {
  const text = await file.text();
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    throw new Error(copy.notJson);
  }
  if (!isObject(content)) throw new Error(copy.notSettings);
  return content;
}

/** The checked settings of a file under their current names. */
async function checkSettings(content: SettingsValues): Promise<SettingsValues> {
  const { valid, errors, values } = await validateConfig(content);
  if (!valid || !values) throw new Error(errors.map(({ path, message }) => copy.problem(path, message)).join("; "));
  return values;
}

async function downloadChanges(fields: SettingField[]) {
  const [effective, defaults] = await Promise.all([fetchConfig(), fetchConfigDefaults()]);
  const today = copy.exportedOn(new Date().toISOString().slice(0, 10));
  downloadFile("crawlviz-settings-changes.md", changesMarkdown(effective, defaults, today, fields), "text/markdown");
}

/** The presets, what can be done with them and with settings files, and how the last action went. */
export function usePresets({ draft, fields, onMerge }: PresetsContext) {
  const { data: presets, error, refetch } = useApiResource("presets", fetchPresets);
  const [outcome, setOutcome] = useState<DraftStatus | null>(null);

  /** Runs an action that answers with what to say when it worked; resolves with whether it did. */
  const run = async (action: () => Promise<string>) => {
    try {
      setOutcome({ ok: true, text: await action() });
      return true;
    } catch (failure) {
      setOutcome({ ok: false, text: failureText(failure) });
      return false;
    }
  };

  const merge = (values: SettingsValues, source: string) => {
    if (presetChanges(values, draft, fields).length === 0) return copy.noEffect(source);
    onMerge(values);
    return copy.inDraft(source);
  };

  return {
    presets,
    status: error ? { ok: false, text: failureText(error) } : outcome,
    apply: (values: SettingsValues, name: string) => {
      setOutcome({ ok: true, text: merge(values, copy.preset(name)) });
    },
    save: (name: string) =>
      run(async () => {
        await savePreset(name);
        refetch();
        return copy.saved(name);
      }),
    remove: (name: string) =>
      run(async () => {
        await deletePreset(name);
        refetch();
        return copy.deleted(name);
      }),
    download: (name: string) =>
      run(async () => {
        downloadJson(`crawlviz-preset-${name}.json`, await exportPreset(name));
        return copy.exportedPreset(name);
      }),
    downloadSettings: () =>
      run(async () => {
        downloadJson("crawlviz-settings.json", await exportConfig());
        return copy.exported;
      }),
    downloadChanges: () =>
      run(async () => {
        await downloadChanges(fields);
        return copy.exportedChanges;
      }),
    upload: (file: File) =>
      run(async () => {
        const content = await readSettingsFile(file);
        if (!content.presets) return merge(await checkSettings(content), file.name);
        const { imported } = await importPresets(content);
        refetch();
        return copy.imported(imported);
      }),
  };
}

export type Presets = ReturnType<typeof usePresets>;
