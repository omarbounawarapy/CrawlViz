import { fetchAuditScore } from "./api";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { figure, GRADE_NAMES } from "./labels";

const { text, background } = getTheme().colors;

export default function AuditScore({ annotator, refreshKey }) {
  const state = useApiResource(`${annotator}:${refreshKey}`, (signal) => fetchAuditScore(annotator, signal));
  if (state.error) return <p style={{ fontSize: 13, color: text.muted }}>No score yet: {state.error.message}</p>;
  if (!state.data) return null;
  const s = state.data;
  return (
    <>
      <p style={{ fontSize: 13, color: text.secondary }}>
        {s.n} of {s.sampled} annotated · binary agreement {figure(s.agreement_binary, 3)} · kappa {figure(s.kappa, 3)} [
        {figure(s.kappa_ci?.[0], 2)}, {figure(s.kappa_ci?.[1], 2)}] · relevant: precision{" "}
        {figure(s.relevant_precision, 2)}, recall {figure(s.relevant_recall, 2)}
      </p>
      {s.human_vs_annotator1 && (
        <p style={{ fontSize: 13, color: text.secondary }}>
          Annotator 2 against annotator 1 on {s.human_vs_annotator1.n} items: agreement{" "}
          {figure(s.human_vs_annotator1.agreement, 3)}, kappa {figure(s.human_vs_annotator1.kappa, 3)} (binary{" "}
          {figure(s.human_vs_annotator1.kappa_binary, 3)}).
        </p>
      )}
      <table style={{ fontSize: 13, borderCollapse: "collapse" }}>
        <caption className="sr-only">Judge label in rows, your label in columns</caption>
        <thead>
          <tr>
            <th scope="col" style={{ padding: "4px 10px", color: text.muted }}>
              judge \ human
            </th>
            {[0, 1, 2].map((c) => (
              <th scope="col" key={c} style={{ padding: "4px 10px", color: text.muted }}>
                {GRADE_NAMES[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.confusion.map((row, r) => (
            <tr key={r}>
              <th scope="row" style={{ padding: "4px 10px", color: text.muted }}>
                {GRADE_NAMES[r]}
              </th>
              {row.map((v, c) => (
                <td
                  key={c}
                  className="num"
                  style={{
                    padding: "4px 10px",
                    textAlign: "right",
                    fontWeight: r === c ? 700 : 400,
                    borderTop: `1px solid ${background.border}`,
                  }}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
