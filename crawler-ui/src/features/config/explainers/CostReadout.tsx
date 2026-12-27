import { useId, useMemo, useState } from "react";
import { NumberField } from "../../../shared/ui";
import { llmCost, type CostInputs, type LlmCost } from "../costModel";
import { costMessages as copy } from "./costMessages";
import styles from "./CostReadout.module.css";
import sample from "./sampleData.json";

const CRAWL_PAGES = 100;
const TOKENS_PER_PRICE = 1e6;

export interface CostReadoutProps extends Omit<CostInputs, "scores"> {
  /** Adds a price per million tokens, which turns the tokens into dollars; it is not saved. */
  priced?: boolean;
}

function describeCrawl({ cap, pagesWithinCap, callsPerPage, tokensPerPage }: LlmCost, price: number | null) {
  if (cap !== null) return copy.capped(cap, pagesWithinCap ?? 0);
  const tokens = tokensPerPage * CRAWL_PAGES;
  const end = price === null ? "." : copy.priced((tokens / TOKENS_PER_PRICE) * price);
  return copy.crawl(CRAWL_PAGES, callsPerPage * CRAWL_PAGES, tokens) + end;
}

/** What the LLM costs under these settings: for one example page, and for a crawl of pages like it. */
export default function CostReadout({ cascade, nlp, llm, prompts, priced = false }: CostReadoutProps) {
  const [price, setPrice] = useState<number | null>(null);
  const priceId = useId();
  const cost = useMemo(
    () => llmCost({ cascade, nlp, llm, prompts, scores: sample.cascadeScores }),
    [cascade, nlp, llm, prompts],
  );
  return (
    <div className={styles.cost}>
      <p className={styles.title}>{copy.title}</p>
      <p>{copy.page(cost.linksToLlm, cost.total, cost.callsPerPage, cost.tokensPerPage)}</p>
      <p className={styles.crawl}>{describeCrawl(cost, price)}</p>
      {priced ? (
        <div className={styles.price}>
          <label htmlFor={priceId}>{copy.price}</label>
          <NumberField id={priceId} value={price} nullable unit="$" onChange={setPrice} />
        </div>
      ) : null}
    </div>
  );
}
