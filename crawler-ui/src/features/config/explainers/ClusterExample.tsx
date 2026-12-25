import { useMemo } from "react";
import { clampRange } from "../rangeModel";
import styles from "./ClusterExample.module.css";
import ExplainerFrame, { PictureNote, PictureText } from "./ExplainerFrame";
import { nlpMessages as copy } from "./nlpMessages";
import sample from "./sampleData.json";
import { clusterAngles } from "./topkModel";

const RADIUS = 78;
const LETTER_DISTANCE = 1.22;
const INKS = 4;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DEGREES_PER_RADIAN = 180 / Math.PI;

const letterOf = (cluster: number) => LETTERS.charAt(cluster % LETTERS.length);

/** The angle at which two directions are `eps` apart in cosine distance. */
const reachOf = (eps: number) => Math.round(Math.acos(clampRange(1 - eps, -1, 1)) * DEGREES_PER_RADIAN);

function LinkDot({ angle, cluster }: { angle: number; cluster: number }) {
  const x = RADIUS * Math.cos(angle / DEGREES_PER_RADIAN);
  const y = -RADIUS * Math.sin(angle / DEGREES_PER_RADIAN);
  if (cluster < 0) return <circle cx={x} cy={y} r="5" className={styles.stray} />;
  return (
    <g>
      <circle cx={x} cy={y} r="5" data-ink={cluster % INKS} className={styles.dot} />
      <PictureText x={x * LETTER_DISTANCE} y={y * LETTER_DISTANCE + 4} textAnchor="middle">
        {letterOf(cluster)}
      </PictureText>
    </g>
  );
}

export interface ClusterExampleProps {
  eps: number;
  minSamples: number;
}

/** DBSCAN on cosine distance: the links are directions on a circle, so an arc is a distance. */
export default function ClusterExample({ eps, minSamples }: ClusterExampleProps) {
  const { angles } = sample.cluster;
  const labels = useMemo(() => clusterAngles(angles, eps, minSamples), [angles, eps, minSamples]);
  const strays = labels.filter((label) => label < 0).length;
  const sizes = [...new Set(labels.filter((label) => label >= 0))].map((cluster) => ({
    letter: letterOf(cluster),
    size: labels.filter((label) => label === cluster).length,
  }));
  return (
    <ExplainerFrame isExample title={copy.cluster} summary={copy.clusterSummary(sizes.length, strays, reachOf(eps))}>
      <svg
        viewBox="-100 -100 200 200"
        role="img"
        aria-label={copy.clusterPicture(angles.length, strays, sizes)}
        className={styles.circle}
      >
        <circle r={RADIUS} className={styles.ring} />
        {angles.map((angle, index) => (
          <LinkDot key={angle} angle={angle} cluster={labels[index] ?? -1} />
        ))}
      </svg>
      <PictureNote>{copy.clusterReading(minSamples)}</PictureNote>
    </ExplainerFrame>
  );
}
