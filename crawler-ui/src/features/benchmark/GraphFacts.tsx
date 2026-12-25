import { formatCount } from "../../shared/lib";
import { Row, ScrollRegion, SectionTitle } from "../common";
import table from "./FigureTable.module.css";
import { figure, GRADE_NAMES, GRADES } from "./labels";
import { overviewMessages as copy } from "./messages";
import type { GraphOverview } from "./replies";

function DepthTable({ name, rows }: { name: string; rows: GraphOverview["depth"] }) {
  return (
    <ScrollRegion label={copy.byDepth(name)}>
      <table className={table.table}>
        <thead>
          <tr>
            <th scope="col">{copy.depth}</th>
            <th scope="col">{copy.pages}</th>
            <th scope="col">{GRADE_NAMES[1]}</th>
            <th scope="col">{GRADE_NAMES[2]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ depth, pages, label1, label2 }) => (
            <tr key={depth}>
              <th scope="row">{depth}</th>
              <td>{formatCount(pages)}</td>
              <td>{formatCount(label1)}</td>
              <td>{formatCount(label2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** One frozen graph in figures: its size, its labels and how far its relevant pages are. */
export default function GraphFacts({ name, graph }: { name: string; graph: GraphOverview }) {
  const titleId = `bench-graph-${name}`;
  const { mean, median, max } = graph.out_degree;
  return (
    <section aria-labelledby={titleId}>
      <SectionTitle id={titleId}>{copy.graph(name)}</SectionTitle>
      <Row label={copy.pagesAndEdges}>
        {formatCount(graph.pages)} / {formatCount(graph.edges)}
      </Row>
      <Row label={copy.pagesByLabel} note={copy.pagesByLabelNote}>
        {GRADES.map((grade) => formatCount(graph.labels[grade] ?? 0)).join(" / ")}
      </Row>
      <Row label={copy.outDegree}>
        {figure(mean, 1)} / {figure(median, Number.isInteger(median) ? 0 : 1)} / {formatCount(max)}
      </Row>
      <Row label={copy.absentLinks} note={copy.absentLinksNote}>
        {formatCount(graph.absent_links)}
      </Row>
      <Row label={copy.unreachable}>{formatCount(graph.relevant_unreachable)}</Row>
      <DepthTable name={name} rows={graph.depth} />
    </section>
  );
}
