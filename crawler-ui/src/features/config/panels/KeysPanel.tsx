import { useState, type SyntheticEvent } from "react";
import { failureText, useApiResource } from "../../../shared/api";
import { Button, ConfirmButton, Field, Select, TextInput } from "../../../shared/ui";
import { SectionTitle } from "../../common";
import { addKey, fetchKeys, fetchProviders, removeKey, type MaskedKey, type ProviderSummary } from "../api";
import { Notice } from "../Notice";
import type { DraftStatus } from "../useSettingsDraft";
import styles from "./KeysPanel.module.css";
import { keyMessages as copy } from "./panelMessages";

const TITLE_ID = "cfg-api-keys";

const loadKeysAndProviders = async (signal: AbortSignal) => {
  const [keys, providers] = await Promise.all([fetchKeys(signal), fetchProviders(signal)]);
  return { keys, providers };
};

interface ProviderKeysProps {
  name: string;
  summary: ProviderSummary;
  keys: MaskedKey[];
  onRemove: (id: string) => void;
}

/** One provider with its stored keys. */
function ProviderKeys({ name, summary, keys, onRemove }: ProviderKeysProps) {
  const isKeyless = !summary.needs_key && keys.length === 0;
  return (
    <div className={styles.provider}>
      <h3 className={styles.name}>
        {name}{" "}
        <span className={styles.facts}>
          {isKeyless ? copy.notNeeded : copy.count(keys.length)}
          {summary.models.length > 0 ? copy.usedWith(summary.models) : null}
        </span>
      </h3>
      {keys.map(({ id, last4 }) => (
        <div key={id} className={styles.key}>
          <code>
            <span aria-hidden="true">••••</span>
            <span className="sr-only">{copy.ending}</span>
            {last4}
          </code>
          {/* A removed key cannot be shown again, so removing takes a second press (WCAG 3.3.4). */}
          <ConfirmButton
            label={copy.remove}
            confirmLabel={copy.confirmRemove}
            aria-label={copy.removeName(last4, name)}
            onConfirm={() => {
              onRemove(id);
            }}
          />
        </div>
      ))}
    </div>
  );
}

interface AddKeyFormProps {
  providers: string[];
  /** Resolves with whether the key was stored. */
  onAdd: (provider: string, secret: string) => Promise<boolean>;
}

function AddKeyForm({ providers, onAdd }: AddKeyFormProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [adding, setAdding] = useState(false);
  const provider = chosen ?? providers[0];
  const submit = async () => {
    if (!provider || !secret.trim() || adding) return;
    setAdding(true);
    if (await onAdd(provider, secret.trim())) setSecret("");
    setAdding(false);
  };
  return (
    <form
      className={styles.form}
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Field label={copy.provider} className={styles.choice}>
        <Select
          value={provider}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
        >
          {providers.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={copy.key} className={styles.secret}>
        <TextInput
          type="password"
          autoComplete="off"
          placeholder={copy.paste}
          value={secret}
          onChange={(event) => {
            setSecret(event.target.value);
          }}
        />
      </Field>
      <Button type="submit" variant="primary" disabled={!provider || !secret.trim() || adding} className={styles.add}>
        {copy.add}
      </Button>
    </form>
  );
}

/**
 * API keys per provider. The backend only ever returns the last four characters; a pasted key is
 * sent once and never shown again.
 */
export default function KeysPanel() {
  const { data, error, refetch } = useApiResource("keys", loadKeysAndProviders);
  const [outcome, setOutcome] = useState<DraftStatus | null>(null);
  const status = error ? { ok: false, text: failureText(error) } : outcome;

  /** Runs a change to the keys, says how it went, and resolves with whether it worked. */
  const change = async (send: () => Promise<unknown>, done: string) => {
    try {
      await send();
    } catch (failure) {
      setOutcome({ ok: false, text: failureText(failure) });
      return false;
    }
    setOutcome({ ok: true, text: done });
    refetch();
    return true;
  };

  return (
    <section aria-labelledby={TITLE_ID}>
      <SectionTitle id={TITLE_ID}>{copy.title}</SectionTitle>
      <p className={styles.lead}>{copy.lead}</p>
      {Object.entries(data?.providers ?? {}).map(([name, summary]) => (
        <ProviderKeys
          key={name}
          name={name}
          summary={summary}
          keys={data?.keys[name] ?? []}
          onRemove={(id) => {
            void change(() => removeKey(name, id), copy.removed(name));
          }}
        />
      ))}
      <AddKeyForm
        providers={Object.keys(data?.providers ?? {})}
        onAdd={(provider, secret) => change(() => addKey(provider, secret), copy.added(provider))}
      />
      {status ? <Notice status={status} /> : null}
    </section>
  );
}
