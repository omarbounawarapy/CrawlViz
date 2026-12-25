/** The words of the panels: header sets, providers and API keys. */
import { formatCount, plural } from "../../../shared/lib";

export const headerMessages = {
  title: "Header sets",
  preview: (name: string) => `Preview of ${name}`,
  inUse: (name: string) => `${name} is already the set in use.`,
  changes: (name: string, count: number) =>
    `${name} changes ${formatCount(count)} ${plural(count, "field", "fields")}:`,
  apply: "Apply to draft",
  cancel: "Cancel",
  using: (name: string) => `Using “${name}”.`,
  custom: "Custom headers.",
  fineTune: " Edit any field of this section to fine-tune.",
} as const;

export const providerMessages = {
  table: "Providers table",
  caption: "Each provider, where its requests go, and what is stored for it.",
  provider: "Provider",
  url: "Request URL",
  models: "Models used by blueprints",
  keys: "API keys",
  stored: (count: number) => `${formatCount(count)} stored`,
  notNeeded: "Not needed",
  noKey: "No key stored",
  noModels: "None yet",
  unavailable: "Unavailable",
  loading: "Loading",
} as const;

export const keyMessages = {
  title: "API keys",
  lead: "Stored in keys.json on the machine running the backend. Only the last four characters are shown. Keys rotate round-robin within a provider.",
  notNeeded: "no key needed",
  count: (count: number) => `${formatCount(count)} ${plural(count, "key", "keys")}`,
  usedWith: (models: string[]) => ` · used with ${models.join(", ")}`,
  ending: "Key ending ",
  remove: "Remove",
  confirmRemove: "Confirm remove",
  removeName: (last4: string, provider: string) => `Remove key ending ${last4} from ${provider}`,
  provider: "Provider",
  key: "API key",
  paste: "Paste the key",
  add: "Add key",
  added: (provider: string) => `Key added to ${provider}. A running crawl picks it up immediately.`,
  removed: (provider: string) => `Key removed from ${provider}.`,
} as const;
