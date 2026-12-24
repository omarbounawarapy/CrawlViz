import { useMemo } from "react";
import { formatScore } from "../../shared/lib";
import { buildPlate } from "./plate";

const STAGE = [
  "var(--color-ink)",
  "var(--color-stage-scored)",
  "var(--color-stage-filtered)",
  "var(--color-stage-fetched)",
];

const STROKE = ["var(--color-ink)", "var(--color-ink-2)", "var(--color-stage-scored)", "var(--color-stage-filtered)"];

/** An illustrative crawl graph, drawn from a seed; `selective` rings the links judged relevant. */
export default function Plate({ seed, branches, compact = false, selective = true }) {
  const plate = useMemo(
    () => buildPlate({ seed, branches, w: compact ? 320 : 640, h: compact ? 260 : 520, reach: compact ? 62 : 130 }),
    [seed, branches, compact],
  );
  const byId = useMemo(() => new Map(plate.nodes.map((n) => [n.id, n])), [plate]);
  const hot = useMemo(
    () =>
      plate.nodes
        .filter((n) => n.depth > 1 && n.score > 0.5 && n.x < plate.w - 230 && n.y > 90)
        .sort(
          (a, b) =>
            Math.hypot(b.x - plate.nodes[0].x, b.y - plate.nodes[0].y) -
            Math.hypot(a.x - plate.nodes[0].x, a.y - plate.nodes[0].y),
        ),
    [plate],
  );
  const lead = hot[0];
  const note = useMemo(() => {
    if (!lead) return null;
    const W = 190,
      H = 58;
    const tries = [
      [1, -1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ]
      .map(([dx, dy]) => {
        const bx = dx > 0 ? lead.x + 34 : lead.x - 34 - W;
        const by = dy < 0 ? lead.y - 34 - H : lead.y + 34;
        const hits = plate.nodes.filter(
          (n) => n.x > bx - 14 && n.x < bx + W + 14 && n.y > by - 14 && n.y < by + H + 14,
        ).length;
        const out =
          bx < plate.box.x ||
          bx + W > plate.box.x + plate.box.w ||
          by < plate.box.y ||
          by + H > plate.box.y + plate.box.h
            ? 50
            : 0;
        return { dx, dy, bx, by, hits: hits + out };
      })
      .sort((a, b) => a.hits - b.hits);
    return { ...tries[0], W, H };
  }, [lead, plate]);
  const k = compact ? 0.55 : 1;
  return (
    <svg
      className="plate-svg"
      viewBox={`${plate.box.x} ${plate.box.y} ${plate.box.w} ${plate.box.h}`}
      role="img"
      aria-label={
        selective
          ? "Illustrative crawl graph. Circles that stand out more are pages further along; red rings mark links judged most relevant; dashed squares are links dropped before fetching."
          : "Illustrative crawl graph that follows every link: the frontier fans out by structure alone, with no relevance marks."
      }
    >
      <g className="plate-edges">
        {plate.edges.map(([a, b], i) => {
          const p = byId.get(a),
            c = byId.get(b);
          return (
            <line
              key={i}
              x1={p.x}
              y1={p.y}
              x2={c.x}
              y2={c.y}
              style={{ animationDelay: `${0.05 + c.depth * 0.12 + i * 0.004}s` }}
            />
          );
        })}
      </g>
      <g className="plate-nodes">
        {plate.nodes.map((n) => {
          const r = (n.depth === 0 ? 11 : 10 - n.depth * 1.6) * k + (compact ? 1 : 0);
          const delay = { animationDelay: `${0.1 + n.depth * 0.12 + n.id * 0.004}s` };
          if (n.kind === "dropped" && selective) {
            return (
              <rect
                key={n.id}
                x={n.x - r}
                y={n.y - r}
                width={r * 2}
                height={r * 2}
                className="plate-drop"
                style={delay}
              />
            );
          }
          return (
            <g key={n.id} className="plate-node" style={delay}>
              {selective && n.depth > 0 && n.score > 0.55 && (
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={r + 3.5}
                  fill="none"
                  stroke="var(--color-vermilion)"
                  strokeWidth={0.75 + n.score * 3}
                  opacity={0.35 + n.score * 0.65}
                />
              )}
              {n.kind === "trusted" && selective ? (
                <rect
                  x={n.x - r}
                  y={n.y - r}
                  width={r * 2}
                  height={r * 2}
                  transform={`rotate(45 ${n.x} ${n.y})`}
                  fill={STAGE[n.depth]}
                  stroke={STROKE[n.depth]}
                  strokeWidth="1.5"
                />
              ) : (
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={r}
                  fill={STAGE[n.depth]}
                  stroke={STROKE[n.depth]}
                  strokeWidth={n.depth === 0 ? 2 : 1.5}
                />
              )}
            </g>
          );
        })}
      </g>
      {!compact && lead && note && (
        <g className="plate-leader" style={{ animationDelay: "0.6s" }}>
          <line
            x1={lead.x + note.dx * 9}
            y1={lead.y + note.dy * 9}
            x2={note.dx > 0 ? note.bx - 4 : note.bx + note.W + 4}
            y2={note.dy < 0 ? note.by + note.H - 4 : note.by + 8}
            stroke="var(--color-vermilion)"
            strokeWidth="1"
          />
          <rect x={note.bx - 10} y={note.by - 6} width={note.W + 20} height={note.H + 12} className="plate-card" />
          <g textAnchor={note.dx > 0 ? "start" : "end"}>
            <text x={note.dx > 0 ? note.bx : note.bx + note.W} y={note.by + 16} className="plate-score">
              {formatScore("nlp", lead.score)}
            </text>
            <text x={note.dx > 0 ? note.bx : note.bx + note.W} y={note.by + 36} className="plate-note">
              Matches the topic; page lists
            </text>
            <text x={note.dx > 0 ? note.bx : note.bx + note.W} y={note.by + 52} className="plate-note">
              the terms the crawl asks for.
            </text>
          </g>
        </g>
      )}
    </svg>
  );
}
