import { formatCount } from "../../shared/lib";
import { getTheme } from "../../theme";
import { Row, SectionTitle } from "../common";
import { Button, ConfirmButton } from "../../shared/ui";
import { useCrawlCost } from "../config";
import { extractedFields } from "./blueprintFormat";

const theme = getTheme();
const { text } = theme.colors;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const count = (x) => Object.keys(x || {}).length;

function ReviewCost({ pages }) {
  const estimate = useCrawlCost(pages);
  if (!estimate) return <Row label="LLM calls (estimate)">…</Row>;
  return (
    <Row
      label="LLM calls (estimate)"
      note={estimate.capped ? "Capped by the per-crawl call limit." : "From the example page, at the saved settings."}
    >
      up to {formatCount(estimate.calls)}
    </Row>
  );
}

/** What the blueprint will run, in words; a saved one can be run or deleted from here. */
export default function BlueprintReview({ blueprint, isSaved, dirty, onRun, onDelete }) {
  return (
    <section aria-labelledby="sec-review">
      <SectionTitle id="sec-review">What this will run</SectionTitle>
      <p
        style={{
          fontFamily: theme.typography.fontDisplay,
          fontSize: 18,
          lineHeight: 1.4,
          color: text.primary,
          marginBottom: 6,
          maxWidth: "52ch",
        }}
      >
        {blueprint.target_topic || "No target topic set."}
      </p>
      <Row label="Starts from">{plural(blueprint.seeds.filter((x) => x.url).length, "page", "pages")}</Row>
      <Row label="Domains">{count(blueprint.domains)}</Row>
      <Row label="Scoring strategy">{blueprint.scoring.strategy}</Row>
      <Row label="Scored by">{blueprint.scoring.params.scoring_type || "—"}</Row>
      <Row label="Extraction fields">{formatCount(extractedFields(blueprint.extraction).length)}</Row>
      <Row label="Stops after">{formatCount(Number(blueprint.stop_conditions.max_nodes))} pages</Row>
      <ReviewCost pages={blueprint.stop_conditions.max_nodes} />
      <Row label="Maximum depth">
        {formatCount(Number(blueprint.stop_conditions.max_depth))} links from a start page
      </Row>
      {isSaved && (
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 24 }}>
          <Button onClick={onRun} disabled={dirty} title={dirty ? "Save first to run the saved version" : undefined}>
            Run this blueprint
          </Button>
          <ConfirmButton label="Delete blueprint" confirmLabel="Confirm delete" onConfirm={onDelete} />
        </div>
      )}
    </section>
  );
}
