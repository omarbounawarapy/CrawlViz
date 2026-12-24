import { useApiResource } from "../../shared/api";
import { formatCost, formatCount, formatDuration, formatTokens } from "../../shared/lib";
import { Button } from "../../shared/ui";
import { ScrollRegion } from "../common";
import { OFFLINE_PROVIDER, cutOffs, verdict, whyMessages as copy } from "./messages";
import { fetchScoreExplanation, type LlmCall } from "./scoreExplanation";
import styles from "./WhyTab.module.css";

/** Where the crawl on screen comes from: the backend's crawl, a recorded run or the sample. */
export type CrawlSource = { kind: "live" } | { kind: "recorded"; runId: string } | { kind: "sample" };

export interface WhyTabProps {
  page: { node_id: string; url: string };
  source: CrawlSource;
}

/** What decided the page's score, with the prompt and the reply when the LLM gave it. */
export function WhyTab({ page, source }: WhyTabProps) {
  const runId = source.kind === "recorded" ? source.runId : null;
  const key = source.kind === "sample" ? null : JSON.stringify([runId, page.node_id, page.url]);
  const { data, error, loading, refetch } = useApiResource(key, (signal) => fetchScoreExplanation(runId, page, signal));

  if (source.kind === "sample") return <p className={styles.text}>{copy.sample}</p>;
  if (loading) {
    return (
      <p role="status" className={styles.text}>
        {copy.loading}
      </p>
    );
  }
  if (error) {
    return (
      <div role="alert" className={styles.text}>
        <p>{copy.failed(error.message)}</p>
        <Button onClick={refetch}>{copy.retry}</Button>
      </div>
    );
  }
  if (!data) return <p className={styles.text}>{copy.otherCrawl}</p>;

  const asked = data.step === "sent_to_llm" || data.step === "llm_gave_no_score";
  return (
    <div className={styles.text}>
      <p className={styles.verdict}>{verdict(data)}</p>
      {asked && (
        <section>
          <h3 className={styles.heading}>{copy.call}</h3>
          {data.llm_call ? <CallDetails call={data.llm_call} /> : <p>{copy.noCall}</p>}
        </section>
      )}
      {data.step !== "seed" && (
        <section>
          <h3 className={styles.heading}>{copy.cutOffs}</h3>
          {data.cascade ? (
            <ul className={styles.rules}>
              {cutOffs(data.cascade).map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          ) : (
            <p>{copy.noCutOffs}</p>
          )}
        </section>
      )}
    </div>
  );
}

function CallDetails({ call }: { call: LlmCall }) {
  const offline = call.provider === OFFLINE_PROVIDER;
  const facts: [string, string][] = [
    ["Model", `${call.model} (${call.provider})`],
    ["Outcome", copy.outcome(call.outcome)],
    ["Time", call.cache_hit ? "Answered from the cache" : formatDuration(call.latency_ms)],
    ["Attempts", formatCount(call.attempts)],
    ["Tokens", `${formatTokens(call.input_tokens)} in, ${formatTokens(call.output_tokens)} out`],
  ];
  if (call.cost_usd !== null) facts.push(["Cost", formatCost(call.cost_usd)]);
  return (
    <>
      <p>{offline ? copy.offline : copy.sharedCall}</p>
      {!offline && (
        <dl className={styles.facts}>
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <PageText label={copy.prompt} text={call.rendered_prompt} />
      <PageText label={copy.reply} text={call.raw_reply} />
    </>
  );
}

/** Text that came from web pages or a model. React writes it as text, never as HTML. */
function PageText({ label, text }: { label: string; text: string | null }) {
  if (text === null) return null;
  return (
    <details className={styles.evidence}>
      <summary>{label}</summary>
      <ScrollRegion label={label} style={{ maxBlockSize: "24rem", overflowY: "auto" }}>
        <pre>{text}</pre>
      </ScrollRegion>
    </details>
  );
}
