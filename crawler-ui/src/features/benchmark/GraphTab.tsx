import { useMemo, useState } from "react";
import { failureText, useApiResource } from "../../shared/api";
import { Field, Select, Status } from "../../shared/ui";
import { SectionTitle } from "../common";
import { GraphView } from "../graph";
import { fetchBenchmarkGraph, fetchBenchmarkPage } from "./api";
import shared from "./Benchmark.module.css";
import { crawlStateOf, type FrozenNode } from "./crawlState";
import styles from "./GraphTab.module.css";
import { gradeName, NOT_AVAILABLE } from "./labels";
import Loading from "./Loading";
import { graphMessages as copy } from "./messages";
import type { FrozenGraph } from "./replies";

const GRAPH_NAME = "isi.json";
/** The most pages the view draws. */
const NODE_LIMIT = 300;
const DEPTHS = [0, 1, 2, 3];
const EXCERPT_LENGTH = 900;
/** The backend sends at most this many of a page's links. */
const LINKS_SENT = 60;

// Mounted once per page, so a page's name never stands above the text of the one before it.
function ChosenPage({ graphName, node }: { graphName: string; node: FrozenNode }) {
  const { data: page, error } = useApiResource(`${graphName}:${node.node_id}`, (signal) =>
    fetchBenchmarkPage(graphName, node.node_id, signal),
  );
  return (
    <>
      <SectionTitle>{node.title}</SectionTitle>
      <p className={shared.note}>
        {copy.page(gradeName(node.label), node.depth)}
        {page && copy.links(page.links.length, page.links.length >= LINKS_SENT)}
      </p>
      {error && <Status ok={false}>{copy.pageFailed(failureText(error))}</Status>}
      {page && <p className={styles.text}>{page.text.slice(0, EXCERPT_LENGTH)}</p>}
    </>
  );
}

function FrozenPlate({ graph, graphName }: { graph: FrozenGraph; graphName: string }) {
  const { nodes, edges } = useMemo(() => crawlStateOf(graph), [graph]);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const chosen = chosenId === null ? undefined : nodes.get(chosenId);
  return (
    <>
      <p className={shared.note}>
        {copy.drawn(graph.shown, graph.total, graph.cross_links)} {copy.topic(graph.topic || NOT_AVAILABLE)}{" "}
        {copy.scale}
      </p>
      <div className={styles.plate}>
        <GraphView
          nodes={nodes}
          edges={edges}
          selectedNodeId={chosen?.node_id ?? null}
          onNodeClick={({ node_id }) => {
            setChosenId(node_id);
          }}
          onBackgroundClick={() => {
            setChosenId(null);
          }}
        />
      </div>
      {chosen && <ChosenPage key={chosen.node_id} graphName={graphName} node={chosen} />}
    </>
  );
}

/** The labelled frozen graph, drawn like a crawl, with the text of the page that is chosen. */
export default function GraphTab() {
  const [depth, setDepth] = useState(1);
  const state = useApiResource(`${GRAPH_NAME}:${String(depth)}`, (signal) =>
    fetchBenchmarkGraph(GRAPH_NAME, { maxDepth: depth, limit: NODE_LIMIT }, signal),
  );
  return (
    <>
      <Field label={copy.depth} hint={copy.depthHint(NODE_LIMIT)}>
        <Select
          value={depth}
          onChange={(event) => {
            setDepth(Number(event.target.value));
          }}
        >
          {DEPTHS.map((choice) => (
            <option key={choice}>{choice}</option>
          ))}
        </Select>
      </Field>
      <Loading state={state}>{(graph) => <FrozenPlate graph={graph} graphName={GRAPH_NAME} />}</Loading>
    </>
  );
}
