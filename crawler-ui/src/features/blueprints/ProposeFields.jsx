import { useState } from "react";
import { useApiMutation } from "../../shared/api";
import { formatCount, plural } from "../../shared/lib/format";
import { Button, Field, TextInput } from "../common";
import { Group, Status } from "../../shared/ui";
import { proposeExtraction } from "./api";
import styles from "./ProposeFields.module.css";

const MAX_PAGES = 3;

const addressesIn = (text) => text.split(/\s+/).filter(Boolean);

/** Why nothing can be proposed yet, or null. */
function missingFor(urls, provider, model) {
  if (!provider || !model) return "Choose an LLM backend and model under Relevance first.";
  if (!urls.length) return "Give the address of a page to read.";
  if (urls.length > MAX_PAGES) return `Give at most ${MAX_PAGES} addresses.`;
  return null;
}

const toFormField = ({ name, selector, type, export_type: exportType }) => ({
  name,
  selector,
  fieldType: type,
  exportType,
  transforms: [{ type: "strip", paramValue: "" }],
});

function ProposedField({ field, pageCount, checked, onToggle }) {
  return (
    <li>
      <label className={styles.choice}>
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <span className={styles.name}>{field.name}</span>
        <span className={styles.note}>
          {field.type}, found on {formatCount(field.pages_matched)} of {formatCount(pageCount)}{" "}
          {plural(pageCount, "page", "pages")}
        </span>
      </label>
      <p className={styles.sample}>{field.samples.join(" · ")}</p>
      <code className={styles.selector}>{field.selector}</code>
    </li>
  );
}

/** What came back: the fields that worked, to pick from, and those that did not. */
function Proposal({ proposal, onAdd }) {
  const [skipped, setSkipped] = useState([]);
  const chosen = proposal.fields.filter((f) => !skipped.includes(f.name));
  const toggle = (name) => setSkipped((s) => (s.includes(name) ? s.filter((n) => n !== name) : [...s, name]));
  return (
    <>
      {proposal.fields.length > 0 && (
        <fieldset className={styles.proposal}>
          <legend>Proposed fields, with what each found</legend>
          <ul className={styles.list}>
            {proposal.fields.map((field) => (
              <ProposedField
                key={field.name}
                field={field}
                pageCount={proposal.pages.length}
                checked={!skipped.includes(field.name)}
                onToggle={() => toggle(field.name)}
              />
            ))}
          </ul>
          <Button variant="primary" disabled={!chosen.length} onClick={() => onAdd(chosen.map(toFormField))}>
            Add {formatCount(chosen.length)} {plural(chosen.length, "field", "fields")}
          </Button>
        </fieldset>
      )}
      {proposal.left_out.length > 0 && (
        <details className={styles.skipped}>
          <summary>
            {formatCount(proposal.left_out.length)} {plural(proposal.left_out.length, "field", "fields")} left out
          </summary>
          <ul>
            {proposal.left_out.map(({ name, reason }) => (
              <li key={name}>
                {name}: {reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** Extraction fields written by the blueprint's LLM from sample pages of the site. */
export default function ProposeFields({ seedUrl, provider, model, onAdd }) {
  const [addresses, setAddresses] = useState(seedUrl ?? "");
  const [wanted, setWanted] = useState("");
  const [proposal, setProposal] = useState(null);
  const { mutate, pending, error } = useApiMutation(proposeExtraction);
  const urls = addressesIn(addresses);
  const missing = missingFor(urls, provider, model);

  const propose = () => {
    setProposal(null);
    // A failure is kept in `error` and shown below.
    mutate({ urls, provider, model, wanted }).then(setProposal, () => {});
  };
  const add = (fields) => {
    onAdd(fields);
    setProposal(null);
  };

  return (
    <Group title="Propose fields from a page">
      <Field
        label="Page addresses"
        hint={`Up to ${MAX_PAGES} pages of the same kind, separated by spaces. More pages give steadier selectors.`}
      >
        {(a) => <TextInput {...a} value={addresses} onChange={(e) => setAddresses(e.target.value)} />}
      </Field>
      <Field label="What to keep" hint="Optional, for example: names, prices and ratings.">
        {(a) => <TextInput {...a} value={wanted} onChange={(e) => setWanted(e.target.value)} />}
      </Field>
      <Button onClick={propose} disabled={pending || Boolean(missing)}>
        {pending ? "Reading the pages…" : "Propose fields"}
      </Button>
      <p className={styles.note}>
        {missing ?? `Reads the pages and asks ${model} once or twice. Each selector is tried before you see it.`}
      </p>
      <div role="status">
        {proposal && !proposal.fields.length && <p>No proposed field worked on these pages. Try another page.</p>}
      </div>
      {error && <Status ok={false}>{error.message}</Status>}
      {proposal && <Proposal proposal={proposal} onAdd={add} />}
    </Group>
  );
}
