import { useMemo, useState } from "react";
import { fetchBenchmarkCurves } from "./api";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { SectionTitle, Tabs, TabPanel, ScrollRegion } from "../common";
import { Explain } from "../../shared/ui";
import ArmLabel from "./ArmLabel";
import CurveTable from "./CurveTable";
import HarvestChart from "./HarvestChart";
import Loading from "./Loading";
import { POLICY_STYLE } from "./policyStyle";
import { LABEL, POLICY_ORDER, num } from "./shared";

const { text, background } = getTheme().colors;

export default function ResultsTab() {
  const [grade, setGrade] = useState("1");
  const state = useApiResource(grade, (signal) => fetchBenchmarkCurves(Number(grade), signal));
  return (
    <>
      <Tabs
        id="grade"
        label="Relevance threshold"
        value={grade}
        onChange={setGrade}
        options={[
          ["1", "Every relevant page"],
          ["2", `${LABEL[2].name} only`],
        ]}
      />
      <TabPanel tabsId="grade" value={grade}>
        <Loading state={state}>{(d) => <Body d={d} />}</Loading>
      </TabPanel>
    </>
  );
}

function Body({ d }) {
  const policies = useMemo(
    () =>
      POLICY_ORDER.filter((p) => d.series[p]).concat(Object.keys(d.series).filter((p) => !POLICY_ORDER.includes(p))),
    [d],
  );
  if (!policies.length) return <p style={{ color: text.muted, marginTop: 16 }}>No valid runs yet.</p>;
  const at = (p, k) => d.series[p].points[k - 1];
  return (
    <>
      <SectionTitle>Harvest@k</SectionTitle>
      <p style={{ fontSize: 13, color: text.muted, marginBottom: 10 }}>
        <Explain text="Share of the first k fetched pages that are relevant, mean over the runs that count (how many, in brackets). Band: cascade 95% CI." />{" "}
        "Short" counts runs that stopped well under their budget; check them on the Runs tab before averaging.
      </p>
      <HarvestChart series={d.series} />
      <ul
        aria-label="Line key"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "4px 18px",
          listStyle: "none",
          padding: 0,
          margin: "8px 0 0",
          fontSize: 12,
        }}
      >
        {policies.map((p) => {
          const s = POLICY_STYLE[p] ?? POLICY_STYLE.random;
          return (
            <li key={p} style={{ display: "flex", alignItems: "center", gap: 6, color: text.secondary }}>
              <svg width="26" height="8" aria-hidden="true">
                <line x1="0" x2="26" y1="4" y2="4" stroke={s.stroke} strokeWidth={s.width} strokeDasharray={s.dash} />
              </svg>
              <ArmLabel id={p} />
            </li>
          );
        })}
      </ul>
      <CurveTable series={d.series} policies={policies} />
      <SectionTitle>Summary</SectionTitle>
      <ScrollRegion label="Summary table">
        <table style={{ fontSize: 13, borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              {[
                "Arm",
                "Runs",
                "@10",
                "@30",
                "@50",
                "Relevant / call",
                "Relevant / 1k tokens",
                "Valid / invalid",
                "Short",
              ].map((h, i) => (
                <th
                  scope="col"
                  key={h}
                  style={{ textAlign: i ? "right" : "left", padding: "6px 8px", color: text.muted, fontWeight: 600 }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {policies.map((p) => {
              const v = d.validity[p] ?? {};
              const cell = (k) =>
                at(p, k)
                  ? `${num(at(p, k).mean, 2)}${at(p, k).ci95 != null ? ` ±${num(at(p, k).ci95, 2)}` : ""}`
                  : "n/a";
              return (
                <tr key={p} style={{ borderTop: `1px solid ${background.border}` }}>
                  <th scope="row" style={{ padding: "6px 8px", fontWeight: 600, textAlign: "left" }}>
                    <ArmLabel id={p} />
                  </th>
                  <td className="num" style={{ textAlign: "right", padding: "6px 8px" }}>
                    {d.series[p].runs}
                  </td>
                  {[10, 30, 50].map((k) => (
                    <td key={k} className="num" style={{ textAlign: "right", padding: "6px 8px" }}>
                      {cell(k)}
                    </td>
                  ))}
                  <td className="num" style={{ textAlign: "right", padding: "6px 8px" }}>
                    {num(d.series[p].rel_per_call, 2)}
                  </td>
                  <td className="num" style={{ textAlign: "right", padding: "6px 8px" }}>
                    {num(d.series[p].rel_per_1k_tokens, 2)}
                  </td>
                  <td className="num" style={{ textAlign: "right", padding: "6px 8px" }}>
                    {v.valid ?? 0} / {v.invalid ?? 0}
                  </td>
                  <td className="num" style={{ textAlign: "right", padding: "6px 8px" }}>
                    {d.series[p].short || "0"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ScrollRegion>
    </>
  );
}
