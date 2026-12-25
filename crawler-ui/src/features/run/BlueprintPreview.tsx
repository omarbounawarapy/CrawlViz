import { getTheme } from "../../theme";
import { formatCount } from "../../shared/lib";
import { Explain } from "../../shared/ui";
import { Row, SectionTitle } from "../common";
import { providerRow } from "../run-mode";
import { llmOf } from "./llmOf";

const theme = getTheme();

function CostRow({ pages, estimate }) {
  if (!estimate) return <Row label="LLM calls (estimate)">{Number.isFinite(Number(pages)) ? "…" : "—"}</Row>;
  return (
    <Row
      label="LLM calls (estimate)"
      note={estimate.capped ? "Capped by the per-crawl call limit." : "From the example page, at this run's settings."}
    >
      up to {formatCount(estimate.calls)}
    </Row>
  );
}

/** What the chosen blueprint will crawl, with what and how far. */
export default function BlueprintPreview({ blueprint, mode, estimate }) {
  if (!blueprint) return null;
  const scoring = blueprint.scoring || {};
  const stop = blueprint.stop_conditions || {};
  // domains and extraction.fields are keyed objects in blueprints, not arrays
  const count = (x) => (Array.isArray(x) ? x.length : Object.keys(x || {}).length);
  const seeds = count(blueprint.domains);
  const fields = count(blueprint.extraction?.fields);
  return (
    <section aria-labelledby="run-preview-title">
      <SectionTitle id="run-preview-title">What this will run</SectionTitle>
      <p
        style={{
          fontFamily: theme.typography.fontDisplay,
          fontSize: 18,
          lineHeight: 1.4,
          color: theme.colors.text.primary,
          marginBottom: 6,
          maxWidth: "52ch",
        }}
      >
        {blueprint.target_topic || "No target topic set."}
      </p>
      {scoring.params?.scoring_type && <Row label="LLM">{providerRow(mode, llmOf(blueprint))}</Row>}
      {scoring.strategy && <Row label="Scoring strategy">{scoring.strategy}</Row>}
      {stop.priority_strategy && <Row label={<Explain text="Priority strategy" />}>{stop.priority_strategy}</Row>}
      {stop.max_nodes && <Row label="Stops after">{formatCount(stop.max_nodes)} pages</Row>}
      {stop.max_nodes && <CostRow pages={stop.max_nodes} estimate={estimate} />}
      {stop.max_depth != null && <Row label="Maximum depth">{formatCount(stop.max_depth)} links from a seed</Row>}
      <Row label="Seed domains">{seeds}</Row>
      <Row label="Extraction fields">{fields}</Row>
    </section>
  );
}
