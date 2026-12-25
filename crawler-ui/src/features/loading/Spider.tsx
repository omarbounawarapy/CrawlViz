import styles from "./Spider.module.css";

const DEFAULT_SIZE_PX = 120;

/** The left legs, from the front: where each leaves the body, its knee and its foot. */
const LEFT_LEGS = [
  { hip: [4, -9], knee: [17, -24], foot: [30, -20] },
  { hip: [5, -6], knee: [24, -15], foot: [38, -6] },
  { hip: [5, -3], knee: [24, 4], foot: [36, 18] },
  { hip: [4, 0], knee: [17, 18], foot: [26, 34] },
] as const;

const SIDES = [-1, 1] as const;

const LEGS = LEFT_LEGS.flatMap(({ hip, knee, foot }, index) =>
  SIDES.map((side) => ({
    key: `${String(index)}${side > 0 ? "right" : "left"}`,
    points: [hip, knee, foot].map(([x, y]) => `${String(x * side)},${String(y)}`).join(" "),
    hip: `${String(hip[0] * side)}px ${String(hip[1])}px`,
    // Neighbours step in turn, and so do the two legs of a pair.
    lags: (index + (side > 0 ? 1 : 0)) % 2 === 1,
  })),
);

export interface SpiderProps {
  size?: number;
  /** Steps in place, unless the reader asked for less motion. */
  isWalking?: boolean;
}

/** The spider seen from above, ink on paper. It is decoration beside a name, so it has none itself. */
export default function Spider({ size = DEFAULT_SIZE_PX, isWalking = false }: SpiderProps) {
  return (
    <svg
      className={styles.spider}
      width={size}
      height={size}
      viewBox="-50 -50 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <g className={isWalking ? styles.walking : undefined}>
        <g className={styles.legs} fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          {LEGS.map(({ key, points, hip, lags }) => (
            <polyline
              key={key}
              className={styles.leg}
              data-lags={lags || undefined}
              points={points}
              style={{ transformOrigin: hip }}
            />
          ))}
        </g>
        <ellipse className={styles.body} cx="0" cy="11" rx="11" ry="15" />
        <path className={styles.mark} d="M-4 6 L4 6 M-3 11 L3 11 M-2 16 L2 16" />
        <circle className={styles.body} cx="0" cy="-8" r="7.5" />
        <circle className={styles.eye} cx="-2.6" cy="-12" r="1.3" />
        <circle className={styles.eye} cx="2.6" cy="-12" r="1.3" />
      </g>
    </svg>
  );
}
