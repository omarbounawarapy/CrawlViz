import * as d3 from "d3";
import { formatDecimal } from "../../shared/lib";
import { getTheme } from "../../theme";
import { ghostKey } from "./pageText";

const theme = getTheme();

const HIT_RADIUS = 8;

/**
 * Draws the links the crawler skipped or followed on trust, around the page they were found on.
 * A click on a skipped link calls `onSkippedClick` with it. The marks are for the pointer only: from
 * the keyboard, the page's Skipped tab lists the same links.
 */
export function drawGhosts(container, candidates, onSkippedClick) {
  const ghostSel = container.select(".ghosts").selectAll("g.ghost-group").data(candidates, ghostKey);

  const ghostEnter = ghostSel
    .enter()
    .append("g")
    .attr("class", "ghost-group")
    .style("cursor", (d) => (d.decision === "dropped" ? "pointer" : "default"));
  ghostEnter.append("circle").attr("r", HIT_RADIUS).attr("fill", "transparent");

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

  container
    .select(".ghosts")
    .selectAll("g.ghost-group")
    .on("click", (event, d) => {
      if (d.decision !== "dropped") return;
      event.stopPropagation();
      onSkippedClick?.(d);
    });

  ghostSel.exit().select("path").transition().duration(200).attr("opacity", 0);
  ghostSel.exit().transition().delay(200).remove();
}
