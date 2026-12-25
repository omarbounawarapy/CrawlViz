import { SectionTitle } from "../common";
import { Button, Field, Grid, Group, TextInput } from "../../shared/ui";
import { BLANK_DOMAIN, BLANK_SEED } from "./blueprintForm";
import { bpId, fieldWith } from "./formField";

/** Where the crawl starts and which links it follows on each domain. */
export default function SourcesStep({ form, set, errorFor }) {
  const field = fieldWith(errorFor);
  const updSeed = (i, patch) => set({ seeds: form.seeds.map((s, idx) => (idx === i ? { ...s, ...patch } : s)) });
  const updDom = (i, patch) => set({ domains: form.domains.map((d, idx) => (idx === i ? { ...d, ...patch } : d)) });

  return (
    <>
      <section aria-labelledby="sec-seeds">
        <SectionTitle id="sec-seeds">Starting pages</SectionTitle>
        <div id="bp-seeds" tabIndex={-1}>
          {form.seeds.map((s, i) => (
            <Group
              key={i}
              title={`Page ${i + 1}`}
              onRemove={
                form.seeds.length > 1 ? () => set({ seeds: form.seeds.filter((_, idx) => idx !== i) }) : undefined
              }
            >
              <Grid>
                {field("URL", bpId("seed", i, "url"), (a, bad) => (
                  <TextInput
                    {...a}
                    invalid={bad}
                    value={s.url}
                    placeholder="https://example.org/wiki/Topic"
                    onChange={(e) => updSeed(i, { url: e.target.value })}
                  />
                ))}
                {field("Domain", bpId("seed", i, "domain"), (a, bad) => (
                  <TextInput
                    {...a}
                    invalid={bad}
                    value={s.domain}
                    placeholder="https://example.org"
                    onChange={(e) => updSeed(i, { domain: e.target.value })}
                  />
                ))}
              </Grid>
            </Group>
          ))}
        </div>
        <Button onClick={() => set({ seeds: [...form.seeds, BLANK_SEED] })}>Add starting page</Button>
      </section>
      <section aria-labelledby="sec-domains">
        <SectionTitle id="sec-domains">Domains</SectionTitle>
        <div id="bp-domains" tabIndex={-1}>
          {form.domains.map((d, i) => (
            <Group
              key={i}
              title={d.key || `Domain ${i + 1}`}
              onRemove={() => set({ domains: form.domains.filter((_, idx) => idx !== i) })}
            >
              <Grid>
                {field(
                  "Domain key",
                  bpId("domain", i, "key"),
                  (a, bad) => (
                    <TextInput
                      {...a}
                      invalid={bad}
                      value={d.key}
                      placeholder="example"
                      onChange={(e) => updDom(i, { key: e.target.value })}
                    />
                  ),
                  { hint: "Matches the key used in starting pages." },
                )}
                {field("Base URL", bpId("domain", i, "base"), (a, bad) => (
                  <TextInput
                    {...a}
                    invalid={bad}
                    value={d.baseUrl}
                    placeholder="https://example.org"
                    onChange={(e) => updDom(i, { baseUrl: e.target.value })}
                  />
                ))}
              </Grid>
              {field(
                "Link XPath",
                bpId("domain", i, "selector"),
                (a, bad) => (
                  <TextInput
                    {...a}
                    invalid={bad}
                    value={d.linkSelector}
                    placeholder=".//a[starts-with(@href, '/wiki/')]"
                    onChange={(e) => updDom(i, { linkSelector: e.target.value })}
                  />
                ),
                { hint: "Picks the links to follow on each page." },
              )}
            </Group>
          ))}
        </div>
        <Button onClick={() => set({ domains: [...form.domains, BLANK_DOMAIN] })}>Add domain</Button>
      </section>
    </>
  );
}
