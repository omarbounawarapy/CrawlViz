import { fetchAuditScore } from "./api";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { LABEL, num } from "./shared";

const { text, background } = getTheme().colors;

export default function AuditScore({ annotator, refreshKey }) {
  const state = useApiResource(`${annotator}:${refreshKey}`, (signal) => fetchAuditScore(annotator, signal));
  if (state.error) return <p style={{ fontSize: 13, color: text.muted }}>No score yet: {state.error.message}</p>;
  if (!state.data) return null;
  const s = state.data;
  return (
    <>
      <p style={{ fontSize: 13, color: text.secondary }}>
        {s.n} of {s.sampled} annotated · binary agreement {num(s.agreement_binary)} · kappa {num(s.kappa)} [
        {num(s.kappa_ci?.[0], 2)}, {num(s.kappa_ci?.[1], 2)}] · relevant: precision {num(s.relevant_precision, 2)},
        recall {num(s.relevant_recall, 2)}
      </p>
      {s.human_vs_annotator1 && (
        <p style={{ fontSize: 13, color: text.secondary }}>
          Annotator 2 against annotator 1 on {s.human_vs_annotator1.n} items: agreement{" "}
          {num(s.human_vs_annotator1.agreement)}, kappa {num(s.human_vs_annotator1.kappa)} (binary{" "}
          {num(s.human_vs_annotator1.kappa_binary)}).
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
                {LABEL[c].name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.confusion.map((row, r) => (
            <tr key={r}>
              <th scope="row" style={{ padding: "4px 10px", color: text.muted }}>
                {LABEL[r].name}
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
