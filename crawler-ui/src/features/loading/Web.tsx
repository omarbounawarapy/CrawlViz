import styles from "./Web.module.css";
import { knots, ringPaths, spokeEnds, WEB_CENTRE, WEB_SIZE } from "./webGeometry";

/** The knot that turns out to be the relevant one. */
const FOUND_KNOT = 5;
const FOUND_RADIUS = 12;
const KNOT_RADIUS = 3;

/** Spokes are drawn first, then the threads, then the knots, each a little after the one before. */
const SPOKE_DELAY = { start: 0.1, step: 0.04 };
const RING_DELAY = { start: 0.5, step: 0.1 };
const KNOT_DELAY = { start: 1, step: 0.04 };

const inTurn = ({ start, step }: typeof SPOKE_DELAY, index: number) => ({
  animationDelay: `${String(start + index * step)}s`,
});

/** The web that is spun behind the start screen; with `isFound`, one of its knots is ringed. */
export default function Web({ isFound }: { isFound: boolean }) {
  const found = knots[FOUND_KNOT];
  return (
    <svg
      className={styles.web}
      viewBox={`0 0 ${String(WEB_SIZE)} ${String(WEB_SIZE)}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {ringPaths.map((path, index) => (
        <path key={path} className={styles.thread} d={path} pathLength="1" style={inTurn(RING_DELAY, index)} />
      ))}
      {spokeEnds.map(({ x, y }, index) => (
        <line
          key={index}
          className={styles.spoke}
          x1={WEB_CENTRE}
          y1={WEB_CENTRE}
          x2={x}
          y2={y}
          pathLength="1"
          style={inTurn(SPOKE_DELAY, index)}
        />
      ))}
      {knots.map(({ x, y, ring }, index) => (
        <circle
          key={index}
          className={styles.knot}
          cx={x}
          cy={y}
          r={KNOT_RADIUS + (ring % KNOT_RADIUS)}
          style={inTurn(KNOT_DELAY, index)}
        />
      ))}
      {found ? (
        <circle className={styles.found} data-shown={isFound || undefined} cx={found.x} cy={found.y} r={FOUND_RADIUS} />
      ) : null}
    </svg>
  );
}
