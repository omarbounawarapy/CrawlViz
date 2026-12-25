import { MISSING, formatCount } from "../../shared/lib";
import { Button, ConfirmButton } from "../../shared/ui";
import { Row, SectionTitle } from "../common";
import { useCrawlCost } from "../config";
import { formToBlueprint, type BlueprintFormState } from "./blueprintForm";
import { extractedFields } from "./blueprintFormat";
import styles from "./BlueprintReview.module.css";
import { reviewMessages as copy } from "./messages";

const TITLE_ID = "sec-review";

function CallsRow({ pages }: { pages: number }) {
  const estimate = useCrawlCost(pages);
  if (!estimate) return <Row label={copy.calls}>{copy.callsPending}</Row>;
  return (
    <Row label={copy.calls} note={estimate.capped ? copy.callsCapped : copy.callsNote}>
      {copy.callsUpTo(estimate.calls)}
    </Row>
  );
}

export interface BlueprintReviewProps {
  form: BlueprintFormState;
  isSaved: boolean;
  dirty: boolean;
  onRun: () => void;
  onDelete: () => void;
}

/** What the blueprint will run, in words; a saved one can be run or deleted from here. */
export function BlueprintReview({ form, isSaved, dirty, onRun, onDelete }: BlueprintReviewProps) {
  const { seeds, domains, scoring, extraction, stop_conditions: limits } = formToBlueprint(form);
  // An emptied box holds no number yet.
  const hasPages = Number.isFinite(limits.max_nodes);
  return (
    <section aria-labelledby={TITLE_ID}>
      <SectionTitle id={TITLE_ID}>{copy.title}</SectionTitle>
      <p className={styles.topic}>{form.targetTopic || copy.noTopic}</p>
      <Row label={copy.startsFrom}>{copy.pages(seeds.filter(({ url }) => url).length)}</Row>
      <Row label={copy.domains}>{formatCount(Object.keys(domains).length)}</Row>
      <Row label={copy.strategy}>{scoring.strategy}</Row>
      <Row label={copy.scoredBy}>{scoring.params.scoring_type || MISSING}</Row>
      <Row label={copy.fields}>{formatCount(extractedFields(extraction).length)}</Row>
      <Row label={copy.stopsAfter}>{hasPages ? copy.pages(limits.max_nodes) : MISSING}</Row>
      {hasPages && <CallsRow pages={limits.max_nodes} />}
      <Row label={copy.depth}>{Number.isFinite(limits.max_depth) ? copy.links(limits.max_depth) : MISSING}</Row>
      {isSaved && (
        <div className={styles.actions}>
          <Button onClick={onRun} disabled={dirty} title={dirty ? copy.saveFirst : undefined}>
            {copy.run}
          </Button>
          <ConfirmButton label={copy.remove} confirmLabel={copy.confirmRemove} onConfirm={onDelete} />
        </div>
      )}
    </section>
  );
}
