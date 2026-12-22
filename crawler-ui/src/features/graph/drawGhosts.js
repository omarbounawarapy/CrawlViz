import * as d3 from "d3";
import { formatDecimal } from "../../shared/lib";
import { getTheme } from "../../theme";
import { ghostKey } from "./pageText";

const theme = getTheme();

/** Draws the links the crawler skipped or followed on trust, around the page they were found on. */
export function drawGhosts(container, candidates) {
  const ghostSel = container.select(".ghosts").selectAll("g.ghost-group").data(candidates, ghostKey);

  const ghostEnter = ghostSel.enter().append("g").attr("class", "ghost-group").style("cursor", "default");

  // Dropped = hollow dashed square; trusted (no LLM) = filled diamond.
  ghostEnter
    .append("path")
    .attr("d", (d) =>
      d3
        .symbol()
        .type(d.decision === "dropped" ? d3.symbolSquare : d3.symbolDiamond)
        .size(0)(),
    )
    .attr("fill", (d) => (d.decision === "dropped" ? theme.colors.background.primary : theme.colors.state.TRUSTED))
    .attr("stroke", (d) => theme.colors.state.label[d.decision === "dropped" ? "DROPPED" : "TRUSTED"])
    .attr("stroke-width", 1)
    .attr("stroke-dasharray", (d) => (d.decision === "dropped" ? "2 1.5" : null))
    .attr("opacity", 0)
    .transition()
    .duration(300)
    .attr("d", (d) =>
      d3
        .symbol()
        .type(d.decision === "dropped" ? d3.symbolSquare : d3.symbolDiamond)
        .size(d.decision === "dropped" ? 34 : 46)(),
    )
    .attr("opacity", 1);

  ghostEnter
    .append("title")
    .text(
      (d) =>
        `${d.decision === "dropped" ? "Skipped: judged off-topic" : "Followed on NLP alone, no LLM call"} (NLP score ${formatDecimal(d.nlp_score ?? 0, 2)})\n${d.url}`,
    );

  ghostSel.exit().select("path").transition().duration(200).attr("opacity", 0);
  ghostSel.exit().transition().delay(200).remove();
}
