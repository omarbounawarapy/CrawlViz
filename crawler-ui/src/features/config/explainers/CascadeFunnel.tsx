import { useMemo } from "react";
import { formatCount } from "../../../shared/lib";
import { MeasureBar } from "../../../shared/ui";
import type { CascadeSettings } from "../crawlSettings";
import styles from "./CascadeFunnel.module.css";
import { cascadeMessages as copy } from "./cascadeMessages";
import { cascadeCounts, type CascadeCounts } from "./cascadeModel";
import ExplainerFrame, { PictureNote } from "./ExplainerFrame";
import sample from "./sampleData.json";
import { ScoreHistogram } from "./ScoreHistogram";

interface Fate {
  label: string;
  count: number;
  colour?: string;
  /** Drawn in stripes: nothing more happens to these links. */
  isDropped?: boolean;
}

/** What can happen to a link, from the weakest scores to the strongest. */
const fatesOf = (counts: CascadeCounts): Fate[] => [
  { label: copy.dropped, count: counts.lowDropped, isDropped: true },
  { label: copy.kept, count: counts.lowKept, colour: "var(--color-stage-filtered)" },
  { label: copy.middle, count: counts.mid, colour: "var(--color-scrollbar)" },
  { label: copy.random, count: counts.highRandom, colour: "var(--color-stage-scored)" },
  { label: copy.top, count: counts.highTop, colour: "var(--color-stage-scored)" },
  { label: copy.trusted, count: counts.highTrusted, colour: "var(--color-ink-2)" },
];

/** One page of example links, split by the two cut-offs, then what the cascade does with each part. */
export default function CascadeFunnel({ cfg }: { cfg: CascadeSettings }) {
  const counts = useMemo(() => cascadeCounts(sample.cascadeScores, cfg), [cfg]);
  const { total, dropped, toLlm, trusted, capped, usedPercentiles } = counts;
  const summary = copy.summary(total, dropped, toLlm, trusted) + (capped > 0 ? copy.heldBack(capped) : "");
  return (
    <ExplainerFrame isExample title={copy.title} summary={summary}>
      <ScoreHistogram scores={sample.cascadeScores} counts={counts} />
      {cfg.percentile_bucketing && !usedPercentiles ? (
        <PictureNote>{copy.smallPage(cfg.percentile_min_links)}</PictureNote>
      ) : null}
      <PictureNote>{copy.fates(total)}</PictureNote>
      <ul className={styles.fates}>
        {fatesOf(counts).map(({ label, count, colour, isDropped }) => (
          <li key={label}>
            <MeasureBar
              tall
              label={label}
              value={formatCount(count)}
              share={count / total}
              colour={colour}
              hatched={isDropped}
            />
          </li>
        ))}
      </ul>
      <PictureNote>{copy.band}</PictureNote>
      {capped > 0 ? <PictureNote>{copy.cap(toLlm, toLlm + capped, capped)}</PictureNote> : null}
    </ExplainerFrame>
  );
}
