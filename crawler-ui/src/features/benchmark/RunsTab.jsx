import { useState } from "react";
import { fetchBenchmarkRuns, fetchBenchmarkRun } from "./api";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { SectionTitle, ScrollRegion } from "../common";
import { Button, Chip, Status } from "../../shared/ui";
import { formatCount } from "../../shared/lib";
import ArmLabel from "./ArmLabel";
import { armName } from "./arms";
import JobPanel from "./JobPanel";
import Loading from "./Loading";
import { figure } from "./labels";
import VisitOrder from "./VisitOrder";

const { text, background } = getTheme().colors;

// Mounted once per run, so a run's name never stands above the visit order of the one before it.
function RunDetail({ name }) {
  const detail = useApiResource(name, (signal) => fetchBenchmarkRun(name, signal));
  return <Loading state={detail}>{(run) => (run ? <VisitOrder run={run} /> : null)}</Loading>;
}

export default function RunsTab() {
  const runs = useApiResource("runs", fetchBenchmarkRuns);
  const [sel, setSel] = useState(null);
  const [show, setShow] = useState({ replay: false, invalid: true });

  return (
    <>
      <JobPanel />
      <SectionTitle>Runs</SectionTitle>
      <div role="group" aria-label="Rows shown" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
        <Chip pressed={show.replay} onClick={() => setShow((s) => ({ ...s, replay: !s.replay }))}>
          Replays
        </Chip>
        <Chip pressed={show.invalid} onClick={() => setShow((s) => ({ ...s, invalid: !s.invalid }))}>
          Invalid
        </Chip>
        <Button variant="quiet" onClick={runs.refetch}>
          Refresh
        </Button>
      </div>
      <p style={{ fontSize: 13, color: text.muted, margin: "0 0 8px", maxWidth: "66ch" }}>
        An invalid run did not do what it was started for, so it is in no average; its reason is in the last column. A
        replay repeats a live run from stored answers and is not counted as another run.
      </p>
      <Loading state={runs}>
        {(list) => (
          <ScrollRegion label="Runs table">
            <table style={{ fontSize: 13, borderCollapse: "collapse", width: "100%" }}>
              <caption className="sr-only">Recorded runs. Choose an arm to see its visit order.</caption>
              <thead>
                <tr>
                  {["Arm", "Repeat", "Budget", "Fetched", "Found", "@30", "Tokens", "Status"].map((h, i) => (
                    <th
                      scope="col"
                      key={h}
                      style={{
                        textAlign: i < 2 ? "left" : "right",
                        padding: "5px 8px",
                        color: text.muted,
                        fontWeight: 600,
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list
                  .filter((r) => (show.replay || !r.replay) && (show.invalid || r.valid))
                  .map((r) => (
                    <tr
                      key={r.name}
                      onClick={() => setSel(r.name)}
                      style={{
                        cursor: "pointer",
                        borderTop: `1px solid ${background.border}`,
                        background:
                          sel === r.name ? "color-mix(in srgb, var(--color-ink) 7%, transparent)" : "transparent",
                        boxShadow: sel === r.name ? `inset 3px 0 0 ${text.primary}` : "none",
                      }}
                    >
                      <th scope="row" style={{ padding: "5px 8px", textAlign: "left", fontWeight: 400 }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSel(r.name);
                          }}
                          aria-pressed={sel === r.name}
                          aria-label={`${armName(r.policy)}${r.replay ? " (replay)" : ""}, repeat ${r.rep}`}
                          style={{
                            background: "none",
                            border: "none",
                            padding: 0,
                            font: "inherit",
                            textAlign: "start",
                            fontWeight: 600,
                            color: text.primary,
                            cursor: "pointer",
                            textDecoration: "underline",
                            textUnderlineOffset: 3,
                          }}
                        >
                          <ArmLabel id={r.policy} />
                          {r.replay ? " (replay)" : ""}
                        </button>
                      </th>
                      <td className="num" style={{ padding: "5px 8px" }}>
                        {r.rep}
                      </td>
                      <td className="num" style={{ padding: "5px 8px", textAlign: "right" }}>
                        {r.budget}
                      </td>
                      <td className="num" style={{ padding: "5px 8px", textAlign: "right" }}>
                        {r.fetched}
                      </td>
                      <td className="num" style={{ padding: "5px 8px", textAlign: "right" }}>
                        {r.found}
                      </td>
                      <td className="num" style={{ padding: "5px 8px", textAlign: "right" }}>
                        {figure(r.harvest30, 2)}
                      </td>
                      <td className="num" style={{ padding: "5px 8px", textAlign: "right" }}>
                        {formatCount(r.input_tokens + r.output_tokens)}
                      </td>
                      <td style={{ padding: "5px 8px", textAlign: "right" }}>
                        <Status live={false} ok={r.valid && !r.short}>
                          {!r.valid ? "invalid" : r.short ? "short" : r.status}
                        </Status>
                        {!r.valid && r.problems?.length > 0 && (
                          <span
                            style={{ display: "block", color: text.muted, maxWidth: "36ch", marginInlineStart: "auto" }}
                          >
                            {r.problems.join("; ")}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </ScrollRegion>
        )}
      </Loading>
      {sel && (
        <>
          <SectionTitle>{sel}</SectionTitle>
          <RunDetail key={sel} name={sel} />
        </>
      )}
    </>
  );
}
