/** The web behind the start screen: straight spokes, threads that sag between them, and knots. */
import { svgNumber } from "../../shared/lib";

/** The drawing is a square of this side. */
export const WEB_SIZE = 640;
export const WEB_CENTRE = WEB_SIZE / 2;

const WEB_RADIUS = 300;
const SPOKES = 12;
const RINGS = 7;
/** Rings lie further apart towards the rim. */
const RING_SPREAD = 1.15;
/** How far a thread is pulled in between two spokes. */
const SAG = 0.965;
/** Knots sit on every other ring, on every third spoke. */
const RING_STEP = 2;
const SPOKE_STEP = 3;

export interface Point {
  x: number;
  y: number;
}

export interface Knot extends Point {
  ring: number;
}

const upTo = (count: number) => Array.from({ length: count }, (_, index) => index);

/** The point at `radius` on a spoke; halves lie between two spokes, and spoke 0 points up. */
function pointOn(spoke: number, radius: number): Point {
  const angle = (spoke / SPOKES) * Math.PI * 2 - Math.PI / 2;
  return { x: WEB_CENTRE + Math.cos(angle) * radius, y: WEB_CENTRE + Math.sin(angle) * radius };
}

const pathPoint = ({ x, y }: Point) => `${svgNumber(x)} ${svgNumber(y)}`;

const ringRadius = (ring: number) => (ring / RINGS) ** RING_SPREAD * WEB_RADIUS;

function ringPath(ring: number): string {
  const radius = ringRadius(ring);
  const threads = upTo(SPOKES).map(
    (spoke) => `Q${pathPoint(pointOn(spoke + 0.5, radius * SAG))} ${pathPoint(pointOn(spoke + 1, radius))}`,
  );
  return [`M${pathPoint(pointOn(0, radius))}`, ...threads].join(" ");
}

function knotsOn(ring: number): Knot[] {
  const first = ring % (RING_STEP * 2) === 0 ? 1 : 0;
  return upTo(SPOKES)
    .filter((spoke) => spoke % SPOKE_STEP === first)
    .map((spoke) => ({ ...pointOn(spoke, ringRadius(ring)), ring }));
}

/** The outer end of each spoke. */
export const spokeEnds = upTo(SPOKES).map((spoke) => pointOn(spoke, WEB_RADIUS));
export const ringPaths = upTo(RINGS).map((index) => ringPath(index + 1));
export const knots = upTo(RINGS + 1)
  .filter((ring) => ring > 0 && ring % RING_STEP === 0)
  .flatMap(knotsOn);
