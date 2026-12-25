import { formatDecimal } from "../../../shared/lib";
import { MeasureBar } from "../../../shared/ui";
import { clampRange } from "../rangeModel";
import ExplainerFrame, { PictureNote } from "./ExplainerFrame";
import { nlpMessages as copy } from "./nlpMessages";
import sample from "./sampleData.json";
import styles from "./TopKExample.module.css";
import { topKMean } from "./topkModel";

/** `target_top_k`: which reference texts count towards a link's similarity to the topic. */
export default function TopKExample({ k }: { k: number }) {
  const { basis, link } = sample.topK;
  const counted = clampRange(k, 1, basis.length);
  const closestFirst = [...basis].sort((a, b) => b.similarity - a.similarity);
  const score = topKMean(
    basis.map(({ similarity }) => similarity),
    counted,
  );
  return (
    <ExplainerFrame isExample title={copy.topK} summary={copy.topKSummary(counted, score)}>
      <PictureNote>{copy.topKLink(link)}</PictureNote>
      <ol className={styles.texts}>
        {closestFirst.map(({ label, similarity }, place) => (
          <li key={label}>
            <MeasureBar
              tall
              label={place < counted ? label : label + copy.notCounted}
              value={formatDecimal(similarity, 2)}
              share={similarity}
              hatched={place >= counted}
            />
          </li>
        ))}
      </ol>
      <PictureNote>{copy.topKReading}</PictureNote>
    </ExplainerFrame>
  );
}
