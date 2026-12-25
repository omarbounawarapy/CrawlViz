import { Button, Field, Grid, Group, TextInput } from "../../shared/ui";
import { SectionTitle } from "../common";
import { BLANK_DOMAIN, BLANK_SEED, type DomainRow, type SeedRow } from "./blueprintForm";
import { fieldAt, withoutRow, withRow, type StepProps } from "./formField";
import { sourcesMessages as copy } from "./messages";

const SEEDS_TITLE_ID = "sec-seeds";
const DOMAINS_TITLE_ID = "sec-domains";

function StartingPages({ form, set, errorFor }: StepProps) {
  const { seeds } = form;
  const at = fieldAt(errorFor);
  const update = (index: number, patch: Partial<SeedRow>) => {
    set({ seeds: withRow(seeds, index, patch) });
  };
  const removeAt = (index: number) => () => {
    set({ seeds: withoutRow(seeds, index) });
  };
  return (
    <section aria-labelledby={SEEDS_TITLE_ID}>
      <SectionTitle id={SEEDS_TITLE_ID}>{copy.seeds}</SectionTitle>
      <div id="bp-seeds" tabIndex={-1}>
        {seeds.map((seed, index) => (
          <Group key={index} title={copy.seed(index + 1)} onRemove={seeds.length > 1 ? removeAt(index) : undefined}>
            <Grid>
              <Field {...at(`bp-seed-${String(index)}-url`)} label={copy.url}>
                <TextInput
                  value={seed.url}
                  placeholder={copy.urlExample}
                  onChange={(event) => {
                    update(index, { url: event.target.value });
                  }}
                />
              </Field>
              <Field {...at(`bp-seed-${String(index)}-domain`)} label={copy.domain} hint={copy.domainHint}>
                <TextInput
                  value={seed.domain}
                  placeholder={copy.siteExample}
                  onChange={(event) => {
                    update(index, { domain: event.target.value });
                  }}
                />
              </Field>
            </Grid>
          </Group>
        ))}
      </div>
      <Button
        onClick={() => {
          set({ seeds: [...seeds, BLANK_SEED] });
        }}
      >
        {copy.addSeed}
      </Button>
    </section>
  );
}

interface DomainFieldsProps {
  domain: DomainRow;
  index: number;
  update: (patch: Partial<DomainRow>) => void;
  errorFor: StepProps["errorFor"];
}

function DomainFields({ domain, index, update, errorFor }: DomainFieldsProps) {
  const at = fieldAt(errorFor);
  return (
    <>
      <Grid>
        <Field {...at(`bp-domain-${String(index)}-key`)} label={copy.key} hint={copy.keyHint}>
          <TextInput
            value={domain.key}
            placeholder={copy.keyExample}
            onChange={(event) => {
              update({ key: event.target.value });
            }}
          />
        </Field>
        <Field {...at(`bp-domain-${String(index)}-base`)} label={copy.baseUrl}>
          <TextInput
            value={domain.baseUrl}
            placeholder={copy.siteExample}
            onChange={(event) => {
              update({ baseUrl: event.target.value });
            }}
          />
        </Field>
      </Grid>
      <Field {...at(`bp-domain-${String(index)}-selector`)} label={copy.selector} hint={copy.selectorHint}>
        <TextInput
          value={domain.linkSelector}
          placeholder={copy.selectorExample}
          onChange={(event) => {
            update({ linkSelector: event.target.value });
          }}
        />
      </Field>
    </>
  );
}

function Domains({ form, set, errorFor }: StepProps) {
  const { domains } = form;
  return (
    <section aria-labelledby={DOMAINS_TITLE_ID}>
      <SectionTitle id={DOMAINS_TITLE_ID}>{copy.domains}</SectionTitle>
      <div id="bp-domains" tabIndex={-1}>
        {domains.map((domain, index) => (
          <Group
            key={index}
            title={domain.key || copy.domainNumber(index + 1)}
            onRemove={() => {
              set({ domains: withoutRow(domains, index) });
            }}
          >
            <DomainFields
              domain={domain}
              index={index}
              errorFor={errorFor}
              update={(patch) => {
                set({ domains: withRow(domains, index, patch) });
              }}
            />
          </Group>
        ))}
      </div>
      <Button
        onClick={() => {
          set({ domains: [...domains, BLANK_DOMAIN] });
        }}
      >
        {copy.addDomain}
      </Button>
    </section>
  );
}

/** Where the crawl starts and which links it follows on each domain. */
export function SourcesStep(props: StepProps) {
  return (
    <>
      <StartingPages {...props} />
      <Domains {...props} />
    </>
  );
}
