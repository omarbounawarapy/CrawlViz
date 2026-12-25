import { useState } from "react";
import { useApiMutation } from "../../shared/api";
import { Button, Field, Group, Status, TextInput } from "../../shared/ui";
import { proposeExtraction, type ExtractionProposal, type ProposedField } from "./api";
import type { FieldRow } from "./blueprintForm";
import { proposeMessages as copy } from "./messages";
import styles from "./ProposeFields.module.css";

const MAX_PAGES = 3;

const addressesIn = (text: string) => text.split(/\s+/).filter(Boolean);

/** Why nothing can be proposed yet, or null. */
function missingFor(urls: string[], provider: string, model: string): string | null {
  if (!provider || !model) return copy.chooseModel;
  if (urls.length === 0) return copy.giveAddress;
  return urls.length > MAX_PAGES ? copy.tooMany(MAX_PAGES) : null;
}

const toFieldRow = ({ name, selector, type, export_type: exportType }: ProposedField): FieldRow => ({
  name,
  selector,
  fieldType: type,
  exportType,
  transforms: [{ type: "strip", paramValue: "" }],
});

interface ProposedChoiceProps {
  field: ProposedField;
  pageCount: number;
  checked: boolean;
  onToggle: () => void;
}

function ProposedChoice({ field, pageCount, checked, onToggle }: ProposedChoiceProps) {
  return (
    <li>
      <label className={styles.choice}>
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <span className={styles.name}>{field.name}</span>
        <span className={styles.note}>{copy.found(field.type, field.pages_matched, pageCount)}</span>
      </label>
      <p className={styles.sample}>{field.samples.join(" · ")}</p>
      <code className={styles.selector}>{field.selector}</code>
    </li>
  );
}

interface ProposalProps {
  proposal: ExtractionProposal;
  onAdd: (fields: FieldRow[]) => void;
}

/** What came back: the fields that worked, to pick from, and those that did not. */
function Proposal({ proposal, onAdd }: ProposalProps) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const chosen = proposal.fields.filter(({ name }) => !skipped.includes(name));
  const toggle = (name: string) => {
    setSkipped((names) => (names.includes(name) ? names.filter((each) => each !== name) : [...names, name]));
  };
  return (
    <>
      {proposal.fields.length > 0 && (
        <fieldset className={styles.proposal}>
          <legend>{copy.proposed}</legend>
          <ul className={styles.list}>
            {proposal.fields.map((field) => (
              <ProposedChoice
                key={field.name}
                field={field}
                pageCount={proposal.pages.length}
                checked={!skipped.includes(field.name)}
                onToggle={() => {
                  toggle(field.name);
                }}
              />
            ))}
          </ul>
          <Button
            variant="primary"
            disabled={chosen.length === 0}
            onClick={() => {
              onAdd(chosen.map(toFieldRow));
            }}
          >
            {copy.add(chosen.length)}
          </Button>
        </fieldset>
      )}
      {proposal.left_out.length > 0 && (
        <details className={styles.skipped}>
          <summary>{copy.leftOut(proposal.left_out.length)}</summary>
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

export interface ProposeFieldsProps {
  /** The page to start from; the first starting page of the blueprint. */
  seedUrl: string | undefined;
  provider: string;
  model: string;
  onAdd: (fields: FieldRow[]) => void;
}

/** Extraction fields written by the blueprint's LLM from sample pages of the site. */
export function ProposeFields({ seedUrl = "", provider, model, onAdd }: ProposeFieldsProps) {
  const [addresses, setAddresses] = useState(seedUrl);
  const [wanted, setWanted] = useState("");
  const [proposal, setProposal] = useState<ExtractionProposal | null>(null);
  const { mutate, pending, error } = useApiMutation(proposeExtraction);
  const urls = addressesIn(addresses);
  const missing = missingFor(urls, provider, model);

  const propose = () => {
    setProposal(null);
    mutate({ urls, provider, model, wanted }).then(setProposal, () => {
      // useApiMutation keeps the error, which is shown below.
    });
  };

  return (
    <Group title={copy.title}>
      <Field label={copy.addresses} hint={copy.addressesHint(MAX_PAGES)}>
        <TextInput
          value={addresses}
          onChange={(event) => {
            setAddresses(event.target.value);
          }}
        />
      </Field>
      <Field label={copy.wanted} hint={copy.wantedHint}>
        <TextInput
          value={wanted}
          onChange={(event) => {
            setWanted(event.target.value);
          }}
        />
      </Field>
      <Button onClick={propose} disabled={pending || missing !== null}>
        {pending ? copy.reading : copy.propose}
      </Button>
      <p className={styles.note}>{missing ?? copy.note(model)}</p>
      <div role="status">{proposal?.fields.length === 0 && <p>{copy.noneWorked}</p>}</div>
      {error && <Status ok={false}>{error.message}</Status>}
      {proposal && (
        <Proposal
          proposal={proposal}
          onAdd={(fields) => {
            onAdd(fields);
            setProposal(null);
          }}
        />
      )}
    </Group>
  );
}
