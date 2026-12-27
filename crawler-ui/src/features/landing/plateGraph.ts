/** The made-up crawl graph drawn on the landing page. It grows from a seed number; it is not crawl data. */

const LAST_DEPTH = 3;
const EDGE_GAP = 16;
const BOX_PADDING = 26;
/** Each ring of pages lies closer to its parents than the one before. */
const REACH_SHRINK = 0.62;
/** Scores under and over which a link on the last ring is dropped, or followed without the LLM. */
const DROP_BELOW = 0.3;
const TRUST_ABOVE = 0.55;

const NOTE = { width: 190, height: 58, gap: 34, margin: 14 };
/** A note that leaves the picture is worse than one that covers this many pages. */
const OUTSIDE_COST = 50;

interface Point {
  x: number;
  y: number;
}

interface Box extends Point {
  width: number;
  height: number;
}

export interface PlatePage extends Point {
  id: number;
  /** 0 is the seed page. */
  depth: number;
  score: number;
  kind: "seed" | "page" | "dropped" | "trusted";
}

export interface PlateGraph {
  seedPage: PlatePage;
  /** The seed page first. */
  pages: PlatePage[];
  links: { from: PlatePage; to: PlatePage }[];
  /** Everything drawn, with some room around it. */
  box: Box;
}

export interface PlateShape {
  width: number;
  height: number;
  /** How far the first ring lies from the seed page. */
  reach: number;
  /** The number the drawing grows from: the same one always gives the same drawing. */
  seed: number;
  branches: number;
}

/** Numbers from 0 to 1 that follow from the seed (a linear congruential generator). */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function kindOf(depth: number, score: number): PlatePage["kind"] {
  if (depth < LAST_DEPTH) return "page";
  if (score < DROP_BELOW) return "dropped";
  return score > TRUST_ABOVE ? "trusted" : "page";
}

function boxAround(points: Point[]): Box {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const x = Math.min(...xs) - BOX_PADDING;
  const y = Math.min(...ys) - BOX_PADDING;
  return { x, y, width: Math.max(...xs) + BOX_PADDING - x, height: Math.max(...ys) + BOX_PADDING - y };
}

export function growPlate({ seed, branches, width, height, reach }: PlateShape): PlateGraph {
  const random = randomFrom(seed);
  /** A number up to `spread` / 2 either side of 0. */
  const jitter = (spread: number) => (random() - 0.5) * spread;
  const seedPage: PlatePage = { id: 0, x: width * 0.46, y: height * 0.5, depth: 0, score: 1, kind: "seed" };
  const pages = [seedPage];
  const links: PlateGraph["links"] = [];

  const grow = (parent: PlatePage, heading: number, distance: number) => {
    const depth = parent.depth + 1;
    const count = depth === 1 ? branches : 2 + Math.floor(random() * 2);
    for (let index = 0; index < count; index++) {
      // The first ring goes all the way round; later pages fan out away from the seed.
      const angle =
        depth === 1
          ? heading + (index * Math.PI * 2) / count + jitter(0.4)
          : heading + (index - (count - 1) / 2) * 0.55 + jitter(0.3);
      const length = distance * (0.75 + random() * 0.5);
      const x = clamp(parent.x + Math.cos(angle) * length, EDGE_GAP, width - EDGE_GAP);
      const y = clamp(parent.y + Math.sin(angle) * length, EDGE_GAP, height - EDGE_GAP);
      const score = clamp(0.9 - depth * 0.18 + jitter(0.6), 0.05, 0.98);
      const page: PlatePage = { id: pages.length, x, y, depth, score, kind: kindOf(depth, score) };
      pages.push(page);
      links.push({ from: parent, to: page });
      if (depth < LAST_DEPTH) grow(page, angle, distance * REACH_SHRINK);
    }
  };
  grow(seedPage, -Math.PI / 2 + 0.3, reach);
  return { seedPage, pages, links, box: boxAround(pages) };
}

export interface PlateNote extends Box {
  page: PlatePage;
  /** Where the note lies from its page: 1 is right or below, -1 left or above. */
  side: Point;
}

const SIDES: Point[] = [
  { x: 1, y: -1 },
  { x: -1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
];

/** How much a note at `corner` hides or sticks out. */
function costAt({ x, y }: Point, { pages, box }: PlateGraph): number {
  const { width, height, margin } = NOTE;
  const covered = pages.filter(
    (page) => page.x > x - margin && page.x < x + width + margin && page.y > y - margin && page.y < y + height + margin,
  ).length;
  const isOutside = x < box.x || y < box.y || x + width > box.x + box.width || y + height > box.y + box.height;
  return covered + (isOutside ? OUTSIDE_COST : 0);
}

/**
 * A promising page with a note beside it, where the note hides the least; of places as good, the one
 * furthest from the seed. Null when no page is promising.
 */
export function placeNote(graph: PlateGraph): PlateNote | null {
  const { seedPage, pages } = graph;
  const { width, height, gap } = NOTE;
  const fromSeed = ({ x, y }: Point) => Math.hypot(x - seedPage.x, y - seedPage.y);
  const [best] = pages
    .filter(({ depth, score }) => depth > 1 && score > 0.5)
    .flatMap((page) =>
      SIDES.map((side) => {
        const x = side.x > 0 ? page.x + gap : page.x - gap - width;
        const y = side.y > 0 ? page.y + gap : page.y - gap - height;
        return { page, side, width, height, x, y, cost: costAt({ x, y }, graph) };
      }),
    )
    .sort((a, b) => a.cost - b.cost || fromSeed(b.page) - fromSeed(a.page));
  return best ?? null;
}
