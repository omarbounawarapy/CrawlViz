import { getTheme } from "../../theme";
import { ScrollRegion } from "../common";
import { armName } from "./arms";
import { num } from "./shared";

const { text, background } = getTheme().colors;

// The curves as numbers, every tenth k: what the chart shows on hover, for keyboard and screen readers.
export default function CurveTable({ series, policies }) {
  const maxK = Math.max(...policies.map((p) => series[p].points.length));
  const ks = [1, ...Array.from({ length: Math.floor(maxK / 10) }, (_, i) => (i + 1) * 10)].filter((k) => k <= maxK);
  const cell = { textAlign: "right", padding: "4px 8px" };
  return (
    <details style={{ margin: "10px 0 0" }}>
      <summary style={{ fontSize: 13, cursor: "pointer", color: text.primary }}>The curves as a table</summary>
      <ScrollRegion label="Curves table">
        <table style={{ fontSize: 12, borderCollapse: "collapse", marginTop: 6 }}>
          <caption className="sr-only">Share of the first k fetched pages that are relevant, mean over repeats</caption>
          <thead>
            <tr>
              <th scope="col" style={{ ...cell, textAlign: "left", color: text.muted }}>
                k
              </th>
              {policies.map((p) => (
                <th scope="col" key={p} style={{ ...cell, color: text.muted }}>
                  {armName(p)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ks.map((k) => (
              <tr key={k} style={{ borderTop: `1px solid ${background.border}` }}>
                <th scope="row" style={{ ...cell, textAlign: "left", fontWeight: 600 }}>
                  {k}
                </th>
                {policies.map((p) => (
                  <td key={p} className="num" style={cell}>
                    {num(series[p].points[k - 1]?.mean, 2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </details>
  );
}
