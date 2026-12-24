import { formatCost, formatCount, formatDuration, formatTokens } from "../../shared/lib";
import { ScrollRegion } from "../common";
import { OFFLINE_PROVIDER, cutOffs, verdict, whyMessages as copy } from "./messages";
import { RecordedPage } from "./RecordedPage";
import type { CrawlSource, PageRef } from "./pageRecord";
import { fetchScoreExplanation, type LlmCall, type ScoreExplanation } from "./scoreExplanation";
import styles from "./WhyTab.module.css";

export interface WhyTabProps {
  page: PageRef;
  source: CrawlSource;
}

/** What decided the page's score, with the prompt and the reply when the LLM gave it. */
export function WhyTab({ page, source }: WhyTabProps) {
  return (
    <RecordedPage page={page} source={source} load={fetchScoreExplanation}>
      {(explanation) => <Explanation data={explanation} />}
    </RecordedPage>
  );
}

function Explanation({ data }: { data: ScoreExplanation }) {
  const asked = data.step === "sent_to_llm" || data.step === "llm_gave_no_score";
  return (
    <>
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
    </>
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
