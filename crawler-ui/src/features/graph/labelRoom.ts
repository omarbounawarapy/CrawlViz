/** Finds room for the writing on the plate: what stands where on screen, and whether a box is clear of it. */
import type { Point } from "./graphTypes";

const CELL_PX = 64;
/** How far two pieces of writing keep apart. */
const GAP_PX = 3;

export interface ScreenBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A page's mark, or one point of a link between two pages. */
type Obstacle =
  { kind: "page"; id: string; at: Point; radius: number } | { kind: "link"; ends: [string, string]; at: Point };

const cellOf = (value: number) => Math.floor(value / CELL_PX);

function* cellsUnder({ left, right, top, bottom }: ScreenBox): Generator<string> {
  for (let column = cellOf(left); column <= cellOf(right); column++) {
    for (let row = cellOf(top); row <= cellOf(bottom); row++) yield `${String(column)},${String(row)}`;
  }
}

const around = ({ x, y }: Point, reach: number): ScreenBox => ({
  left: x - reach,
  right: x + reach,
  top: y - reach,
  bottom: y + reach,
});

const overlap = (a: ScreenBox, b: ScreenBox, gap: number) =>
  a.right + gap >= b.left && a.left - gap <= b.right && a.bottom + gap >= b.top && a.top - gap <= b.bottom;

const holds = ({ left, right, top, bottom }: ScreenBox, { x, y }: Point) =>
  x > left && x < right && y > top && y < bottom;

/** From the point to the nearest place in the box. */
const distanceTo = ({ left, right, top, bottom }: ScreenBox, { x, y }: Point) =>
  Math.hypot(Math.max(left, Math.min(x, right)) - x, Math.max(top, Math.min(y, bottom)) - y);

/** Obstacles are kept by cell, so a box is only held against what lies near it. */
export class LabelRoom {
  private readonly cells = new Map<string, Obstacle[]>();
  private readonly taken: ScreenBox[] = [];

  addPage(id: string, at: Point, radius: number): void {
    this.add({ kind: "page", id, at, radius }, around(at, radius));
  }

  addLinkPoint(ends: [string, string], at: Point): void {
    this.add({ kind: "link", ends, at }, around(at, 0));
  }

  /** Keeps this place for writing. */
  take(box: ScreenBox): void {
    this.taken.push(box);
  }

  /** How many link points writing of page `owner` would cover here; null when a page or other writing is in the way. */
  linksUnder(box: ScreenBox, owner: string): number | null {
    if (this.taken.some((other) => overlap(box, other, GAP_PX))) return null;
    let links = 0;
    for (const obstacle of this.near(box)) {
      if (obstacle.kind === "page") {
        if (obstacle.id !== owner && distanceTo(box, obstacle.at) < obstacle.radius) return null;
      } else if (!obstacle.ends.includes(owner) && holds(box, obstacle.at)) links += 1;
    }
    return links;
  }

  private add(obstacle: Obstacle, box: ScreenBox): void {
    for (const cell of cellsUnder(box)) {
      const known = this.cells.get(cell);
      if (known) known.push(obstacle);
      else this.cells.set(cell, [obstacle]);
    }
  }

  private near(box: ScreenBox): Set<Obstacle> {
    return new Set([...cellsUnder(box)].flatMap((cell) => this.cells.get(cell) ?? []));
  }
}
