import { useEffect, useState } from "react";
import { getTheme } from "../../theme";
import { armName } from "./arms";
import { POLICY_ORDER } from "./shared";
import { POLICY_STYLE } from "./policyStyle";
import { formatDecimal } from "../../shared/lib";

const { text, background } = getTheme().colors;
const W = 640,
  H = 300,
  M = { l: 44, r: 205, t: 12, b: 42 };

const HOVER_WIDTH = 215;

export default function HarvestChart({ series }) {
  const policies = POLICY_ORDER.filter((p) => series[p]).concat(
    Object.keys(series).filter((p) => !POLICY_ORDER.includes(p)),
  );
  const maxK = Math.max(...policies.map((p) => series[p].points.length));
  const x = (k) => M.l + ((k - 1) / Math.max(1, maxK - 1)) * (W - M.l - M.r);
  const y = (v) => H - M.b - v * (H - M.t - M.b);
  const [hover, setHover] = useState(null);
  // The hover box can be dismissed without moving the pointer (WCAG 1.4.13).
  useEffect(() => {
    if (hover == null) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setHover(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hover]);
  // Direct labels sit at the line ends; push them apart so they never overprint.
  const ends = policies
    .map((p) => {
      const pts = series[p].points.filter((d) => d.mean != null);
      return { p, y: pts.length ? y(pts[pts.length - 1].mean) + 4 : null, k: pts.length ? pts[pts.length - 1].k : 1 };
    })
    .filter((e) => e.y != null)
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  const labelY = Object.fromEntries(ends.map((e) => [e.p, e.y]));
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const xt = [1, 10, 30, 50, 100].filter((k) => k <= maxK);
  // The picture's text alternative: the ranking at the last k every policy reached.
  const kEnd = Math.min(
    ...policies.map((p) => series[p].points.filter((d) => d.mean != null).length).filter(Boolean),
    maxK,
  );
  const ranking = policies
    .map((p) => [p, series[p].points[kEnd - 1]?.mean])
    .filter(([, v]) => v != null)
    .sort((a, b) => b[1] - a[1])
    .map(([p, v]) => `${armName(p)} ${formatDecimal(v, 2)}`)
    .join(", ");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      style={{ width: "100%", maxWidth: W }}
      aria-label={`Harvest rate against pages fetched, one line per arm. At k = ${kEnd}: ${ranking}. The table under the chart has the values.`}
      onMouseLeave={() => setHover(null)}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const px = ((e.clientX - r.left) / r.width) * W;
        setHover(Math.min(maxK, Math.max(1, Math.round(1 + ((px - M.l) / (W - M.l - M.r)) * (maxK - 1)))));
      }}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke={background.border} />
          <text x={M.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={text.muted}>
            {t}
          </text>
        </g>
      ))}
      {xt.map((k) => (
        <text key={k} x={x(k)} y={H - M.b + 18} textAnchor="middle" fontSize="11" fill={text.muted}>
          {k}
        </text>
      ))}
      <text x={(M.l + W - M.r) / 2} y={H - 5} textAnchor="middle" fontSize="11" fill={text.muted}>
        pages fetched (k)
      </text>
      <text
        transform={`translate(12 ${(M.t + H - M.b) / 2}) rotate(-90)`}
        textAnchor="middle"
        fontSize="11"
        fill={text.muted}
      >
        share relevant
      </text>
      {policies.map((p) => {
        const pts = series[p].points.filter((d) => d.mean != null);
        const s = POLICY_STYLE[p] ?? POLICY_STYLE.random;
        const band = pts.filter((d) => d.ci95 != null);
        const last = pts[pts.length - 1];
        return (
          <g key={p}>
            {p === "cascade" && band.length > 1 && (
              <path
                fill={s.stroke}
                opacity="0.12"
                d={
                  "M" +
                  band.map((d) => `${x(d.k)},${y(Math.min(1, d.mean + d.ci95))}`).join("L") +
                  "L" +
                  [...band]
                    .reverse()
                    .map((d) => `${x(d.k)},${y(Math.max(0, d.mean - d.ci95))}`)
                    .join("L") +
                  "Z"
                }
              />
            )}
            <path
              fill="none"
              stroke={s.stroke}
              strokeWidth={s.width}
              strokeDasharray={s.dash}
              d={"M" + pts.map((d) => `${x(d.k)},${y(d.mean)}`).join("L")}
            />
            {last && (
              <text x={x(last.k) + 6} y={labelY[p]} fontSize="11" fill={text.primary}>
                {armName(p)} ({series[p].runs})
              </text>
            )}
          </g>
        );
      })}
      {hover &&
        (() => {
          const rows = policies
            .map((p) => [p, series[p].points[hover - 1]?.mean])
            .filter(([, v]) => v != null)
            .sort((a, b) => b[1] - a[1]);
          const left = x(hover) > W / 2;
          const bx = left ? x(hover) - HOVER_WIDTH - 8 : x(hover) + 8;
          return (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={H - M.b} stroke={text.muted} strokeDasharray="2 2" />
              <rect
                x={bx}
                y={M.t}
                width={HOVER_WIDTH}
                height={20 + rows.length * 15}
                fill={background.panel}
                stroke={background.border}
              />
              <text x={bx + 8} y={M.t + 14} fontSize="11" fontWeight="600" fill={text.primary}>
                k = {hover}
              </text>
              {rows.map(([p, v], i) => (
                <text key={p} x={bx + 8} y={M.t + 29 + i * 15} fontSize="11" fill={text.primary}>
                  {armName(p)}: {formatDecimal(v, 2)}
                </text>
              ))}
            </g>
          );
        })()}
    </svg>
  );
}
