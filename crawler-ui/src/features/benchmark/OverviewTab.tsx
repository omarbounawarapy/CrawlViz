import { useApiResource } from "../../shared/api";
import { fetchBenchmarkOverview } from "./api";
import styles from "./Benchmark.module.css";
import GraphFacts from "./GraphFacts";
import Loading from "./Loading";
import { overviewMessages as copy } from "./messages";
import ProtocolSections from "./ProtocolSections";
import type { ProtocolSummary } from "./replies";

const hasProtocol = (protocol: ProtocolSummary) => protocol.hypotheses.length > 0 || protocol.arms.length > 0;

/** What the study asks, how it is set up, and the frozen graphs it runs on. */
export default function OverviewTab() {
  const state = useApiResource("overview", fetchBenchmarkOverview);
  return (
    <Loading state={state}>
      {({ protocol, runs, graphs }) => (
        <>
          {hasProtocol(protocol) ? (
            <ProtocolSections protocol={protocol} runs={runs} />
          ) : (
            <p className={styles.note}>{copy.noProtocol}</p>
          )}
          {Object.entries(graphs).map(([name, graph]) => (
            <GraphFacts key={name} name={name} graph={graph} />
          ))}
        </>
      )}
    </Loading>
  );
}
