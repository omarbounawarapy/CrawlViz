import { useMemo } from "react";
import { getTheme } from "../../../theme";
import useReducedMotion from "./useReducedMotion";
import { priorityParts, rank } from "./strategyModel";
import sample from "./sampleData.json";
import { formatDecimal } from "../../../shared/lib";
import FillDefs from "./FillDefs";
import { FILLS, LLM_FILL, paint } from "./strategyFills";

const theme = getTheme();
const { text, background } = theme.colors;

const ROW = 34,
  BAR_W = 200;

/** The example links in the order the weights give them, each bar split into what adds up its score. */
export default function StrategyRanking({ active, weights, nlp, llm }) {
  const reduced = useReducedMotion();
  const order = useMemo(() => rank(sample.strategyLinks, weights, nlp, llm), [weights, nlp, llm]);
  const results = useMemo(
    () => sample.strategyLinks.map((l) => priorityParts(l, weights, nlp, llm)),
    [weights, nlp, llm],
  );
  const scale = Math.max(...results.map((r) => r.total), 1e-6);
  const barKeys = [...new Set(results.flatMap((r) => r.parts.filter((p) => p.value > 0).map((p) => p.key)))];
  const legend = [
    ...barKeys.map((k, i) => ({ key: k, name: k.replace(/_/g, " "), fill: paint(FILLS[i % FILLS.length]) })),
    { key: "llm", name: "LLM score", fill: LLM_FILL },
  ];
  const fillOf = Object.fromEntries(legend.map((l) => [l.key, l.fill]));
  return (
    <>
      <FillDefs />
      <ol
        aria-label={`Example links in ${active} order`}
        style={{ listStyle: "none", margin: "0 0 4px", padding: 0, position: "relative", height: ROW * order.length }}
      >
        {order.map((idx, pos) => {
          const link = sample.strategyLinks[idx];
          const r = results[idx];
          let offset = 0;
          const segs = [...r.parts.filter((p) => p.value > 0), { key: "llm", value: r.llm }].filter((s) => s.value > 0);
          return (
            <li
              key={link.label}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: pos * ROW,
                height: ROW,
                display: "flex",
                alignItems: "center",
                gap: 8,
                // Opaque, so a row sliding past another hides it rather than printing over it.
                background: background.panel,
                zIndex: order.length - pos,
                transition: reduced ? "none" : "top 320ms ease",
              }}
            >
              <span style={{ flex: "1 1 auto", minWidth: 0, fontSize: 13, lineHeight: 1.2, color: text.primary }}>
                {link.label}
                <span style={{ color: text.muted }}> · depth {link.depth}</span>
              </span>
              {/* The bar's name lists every part, so the split is read, not only seen (WCAG 1.1.1). */}
              <svg
                viewBox={`0 0 ${BAR_W} 16`}
                preserveAspectRatio="none"
                height="16"
                role="img"
                style={{ width: `min(${BAR_W}px, 42%)`, flexShrink: 0 }}
                aria-label={`Priority ${formatDecimal(r.total, 1)}: ${segs.map((g) => `${g.key === "llm" ? "LLM score" : g.key.replace(/_/g, " ")} ${formatDecimal(g.value, 2)}`).join(", ")}`}
              >
                {segs.map((g) => {
                  const w = (g.value / scale) * BAR_W;
                  const el = (
                    <rect
                      key={g.key}
                      x={offset}
                      y="0"
                      width={Math.max(w, 0)}
                      height="16"
                      fill={fillOf[g.key]}
                      stroke={background.panel}
                      strokeWidth="1"
                    />
                  );
                  offset += w;
                  return el;
                })}
              </svg>
              <span
                aria-hidden="true"
                style={{ fontSize: 13, color: text.secondary, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}
              >
                {formatDecimal(r.total, 1)}
              </span>
            </li>
          );
        })}
      </ol>

      {/* The scale: bars share one length per unit, so the longest bar is the largest total on this page. */}
      <div
        aria-hidden="true"
        style={{ display: "flex", alignItems: "center", gap: 8, margin: "0 0 8px", fontSize: 12, color: text.muted }}
      >
        <span style={{ flex: "1 1 auto" }} />
        <span
          style={{
            width: `min(${BAR_W}px, 42%)`,
            flexShrink: 0,
            marginRight: 36,
            display: "flex",
            justifyContent: "space-between",
            borderTop: `1px solid ${background.border}`,
            paddingTop: 2,
          }}
        >
          <span>0</span>
          <span>{formatDecimal(scale, 1)} (longest bar)</span>
        </span>
      </div>
      <ul
        aria-label="Bar parts"
        style={{
          listStyle: "none",
          padding: 0,
          display: "flex",
          flexWrap: "wrap",
          gap: "2px 14px",
          margin: "0 0 14px",
          fontSize: 12,
          color: text.secondary,
        }}
      >
        {legend.map((l) => (
          <li key={l.key} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <svg width="12" height="12" aria-hidden="true">
              <rect width="12" height="12" fill={l.fill} />
            </svg>
            {l.name}
          </li>
        ))}
      </ul>
    </>
  );
}
