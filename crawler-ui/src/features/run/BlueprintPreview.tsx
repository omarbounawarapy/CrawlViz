import { MISSING, formatCount } from "../../shared/lib";
import { Explain } from "../../shared/ui";
import { extractedFields } from "../blueprints";
import { Row, SectionTitle } from "../common";
import { providerRow, type RunMode } from "../run-mode";
import styles from "./BlueprintPreview.module.css";
import { previewMessages as copy } from "./messages";
import { llmOf, type RunBlueprint } from "./runBlueprint";

export interface CallEstimate {
  calls: number;
  capped: boolean;
}

export interface BlueprintPreviewProps {
  blueprint: RunBlueprint;
  mode: RunMode | undefined;
  /** The LLM calls the crawl may make: "loading" until they are known, null when that cannot be said. */
  estimate: CallEstimate | "loading" | null;
}

function CallsRow({ estimate }: Pick<BlueprintPreviewProps, "estimate">) {
  if (estimate === null || estimate === "loading") {
    return <Row label={copy.calls}>{estimate === null ? MISSING : copy.callsPending}</Row>;
  }
  return (
    <Row label={copy.calls} note={estimate.capped ? copy.callsCapped : copy.callsNote}>
      {copy.callsUpTo(estimate.calls)}
    </Row>
  );
}

/** What the chosen blueprint will crawl, with what and how far. */
export function BlueprintPreview({ blueprint, mode, estimate }: BlueprintPreviewProps) {
  const { domains = {}, extraction, scoring, stop_conditions: stop } = blueprint;
  const depth = stop?.max_depth ?? null;
  return (
    <section aria-labelledby="run-preview-title">
      <SectionTitle id="run-preview-title">{copy.title}</SectionTitle>
      <p className={styles.topic}>{blueprint.target_topic || copy.noTopic}</p>
      {scoring?.params?.scoring_type && <Row label={copy.llm}>{providerRow(mode, llmOf(blueprint))}</Row>}
      {scoring?.strategy && <Row label={copy.strategy}>{scoring.strategy}</Row>}
      {stop?.priority_strategy && <Row label={<Explain text={copy.priorityStrategy} />}>{stop.priority_strategy}</Row>}
      {stop?.max_nodes && (
        <>
          <Row label={copy.stopsAfter}>{copy.pages(stop.max_nodes)}</Row>
          <CallsRow estimate={estimate} />
        </>
      )}
      {depth !== null && <Row label={copy.maxDepth}>{copy.links(depth)}</Row>}
      <Row label={copy.seedDomains}>{formatCount(Object.keys(domains).length)}</Row>
      <Row label={copy.fields}>{formatCount(extractedFields(extraction).length)}</Row>
    </section>
  );
}
