import { classNames } from "../../shared/ui";
import { armName } from "./arms";
import styles from "./Benchmark.module.css";
import { jobMessages as copy } from "./messages";
import type { TokenEstimate } from "./replies";

/** Groq's daily token cap. */
const DAILY_CAP = 200_000;
/** The share of the cap above which a run is better split. */
const LARGE_SHARE = 0.5;

export interface TokenEstimateNoteProps {
  arm: string;
  /** What the arm's recorded runs used; undefined when it has none. */
  recorded: TokenEstimate["arms"][string];
  repeats: number;
}

/** What a run would use of the provider's daily cap, from the runs recorded so far. */
export default function TokenEstimateNote({ arm, recorded, repeats }: TokenEstimateNoteProps) {
  if (!recorded) return <p className={styles.note}>{copy.noEstimate(armName(arm), DAILY_CAP)}</p>;
  const tokens = recorded.tokens_for_budget * repeats;
  const share = tokens / DAILY_CAP;
  const large = share > LARGE_SHARE;
  return (
    <p className={classNames(styles.note, large && styles.failure)}>
      {copy.estimate(tokens, recorded.runs, armName(arm), recorded.tokens_per_page)}:{" "}
      {copy.shareOfCap(share, DAILY_CAP)}
      {large && ` ${copy.tooLarge}`}
    </p>
  );
}
