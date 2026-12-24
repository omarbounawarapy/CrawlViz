import type { CSSProperties } from "react";
import { stateLabel } from "../../utils/formatters";
import styles from "./StateBadge.module.css";

/** The page's stage in words, beside the mark the graph gives it. */
export default function StateBadge({ state }: { state: string }) {
  const stage = `--color-stage-${state.toLowerCase()}`;
  const colours = {
    "--state-fill": `var(${stage}, transparent)`,
    "--state-stroke": `var(${stage}-stroke, var(--color-muted))`,
  } as CSSProperties;
  return (
    <span className={styles.badge}>
      <span aria-hidden="true" className={styles.swatch} style={colours} />
      {stateLabel(state)}
    </span>
  );
}
