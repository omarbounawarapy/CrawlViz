import * as d3 from "d3";
import { colorVar, typography } from "../../shared/theme";
import { relevanceOf } from "./foldView";
import { RELEVANCE, STAGE_FILL, STAGE_STROKE } from "./graphColors";
import { radiusOf } from "./pageText";
import { spokenName } from "./spokenName";

const fillFor = (d) => (d.isAggregate ? colorVar.paper : (STAGE_FILL[d.state] ?? STAGE_FILL.CREATED));

/** Adds the new pages' groups, with their dragging, keys and clicks. */
function enterPages(plate, nodeSel, { onActivate, onKey }) {
  return nodeSel
    .enter()
    .append("g")
    .attr("class", "node-group")
    .style("cursor", "pointer")
    .call(
      d3
        .drag()
        .clickDistance(4) // a click is not a drag: do not reheat the layout for it
        .on("start", (e, d) => {
          d.dragging = true;
        })
        .on("drag", (e, d) => {
          d.x = e.x;
          d.y = e.y;
          plate.paint();
        })
        // Let go and the page returns to its place in the tree.
        .on("end", (e, d) => {
          d.dragging = false;
          plate.retarget(250);
        }),
    )
    .attr("role", "button")
    .on("keydown", (event, d) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onActivate(d);
      } else onKey(event, d);
    })
    .on("focus", (event, d) => {
      plate.roverId = d.id;
    })
    .on("click", (event, d) => {
      event.stopPropagation();
      plate.roverId = d.id;
      onActivate(d);
    });
}

/** The marks inside a new page's group: relevance ring, body, selection ring, label and score. */
function appendMarks(nodeEnter, animate) {
  // Relevance ring: the one place vermilion appears. Thicker and denser
  // = the crawler judged this link more promising.
  nodeEnter.append("circle").attr("class", "relevance-ring").attr("fill", "none");

  nodeEnter
    .append("circle")
    .attr("class", "body")
    .attr("r", 0)
    .transition()
    .duration(animate ? 500 : 0)
    .attr("r", radiusOf);

  nodeEnter
    .append("circle")
    .attr("class", "selection-ring")
    .attr("r", 0)
    .attr("fill", "none")
    .attr("stroke", colorVar.ink)
    .attr("stroke-width", 1.5)
    .attr("stroke-dasharray", "3 2")
    .attr("opacity", 0);

  nodeEnter
    .append("text")
    .attr("class", "label")
    .attr("text-anchor", "middle")
    .attr("font-size", 12)
    .attr("font-family", typography.label.family)
    .attr("fill", colorVar.ink2)
    .attr("stroke", colorVar.paper)
    .attr("stroke-width", 3)
    .attr("paint-order", "stroke")
    .attr("pointer-events", "none")
    .style("display", "none");

  nodeEnter
    .append("line")
    .attr("class", "leader")
    .attr("stroke", RELEVANCE)
    .attr("stroke-width", 1)
    .attr("pointer-events", "none")
    .style("display", "none");

  nodeEnter
    .append("text")
    .attr("class", "score")
    .attr("text-anchor", "start")
    .attr("font-size", 12)
    .attr("font-weight", 600)
    .attr("font-family", typography.data.family)
    .attr("fill", RELEVANCE)
    .attr("pointer-events", "none")
    .style("display", "none");
}

function styleMarks(nodeAll, { relOf, vis, selectedNodeId }) {
  // Ring weight, like every rule, is in screen pixels (see global.css): it does not thin out as the plate zooms out.
  nodeAll
    .select("circle.relevance-ring")
    .attr("r", (d) => radiusOf(d) + 3.5)
    .attr("stroke", RELEVANCE)
    .attr("stroke-width", (d) => {
      const r = relOf(d);
      return r == null ? 0 : 0.75 + r * 3.25;
    })
    .attr("stroke-opacity", (d) => {
      const r = relOf(d);
      return r == null ? 0 : 0.35 + r * 0.65;
    })
    .attr("opacity", vis);

  nodeAll
    .select("circle.body")
    .attr("r", radiusOf)
    .attr("fill", (d) => fillFor(d))
    .attr("stroke", (d) => (d.isAggregate ? colorVar.ink2 : (STAGE_STROKE[d.state] ?? colorVar.ink2)))
    .attr("stroke-width", (d) => (d.state === "EXPANDED" ? 2 : 1))
    .attr("stroke-dasharray", (d) => (d.isAggregate ? "3 2" : null))
    .attr("opacity", vis);

  nodeAll
    .select(".selection-ring")
    .attr("r", (d) => radiusOf(d) + 9)
    .attr("opacity", (d) => ((d.node_id ?? d.id) === selectedNodeId ? 1 : 0));
}

/** The one tab stop for the whole plate: the selected page, else the one last focused, else the seed. */
function chooseTabStop(plate, d3Nodes, selectedNodeId) {
  const ids = new Set(d3Nodes.map((n) => n.id));
  if (!ids.has(plate.roverId)) plate.roverId = null;
  if (selectedNodeId && ids.has(selectedNodeId)) plate.roverId = selectedNodeId;
  if (!plate.roverId) plate.roverId = (d3Nodes.find((n) => !n.parent_id || n.depth === 0) ?? d3Nodes[0])?.id ?? null;
}

function countChildren(nodes) {
  const childCount = new Map();
  for (const n of nodes.values()) if (n.parent_id) childCount.set(n.parent_id, (childCount.get(n.parent_id) ?? 0) + 1);
  return childCount;
}

export function drawPages(
  plate,
  { vis, matchesSearch, animate, maxPriority, selectedNodeId, ghostCounts, onActivate, onKey },
) {
  const d3Nodes = Array.from(plate.nodes.values());
  const nodeSel = plate.container
    .select(".nodes")
    .selectAll("g.node-group")
    .data(d3Nodes, (d) => d.id);
  const nodeEnter = enterPages(plate, nodeSel, { onActivate, onKey });
  appendMarks(nodeEnter, animate);
  const nodeAll = nodeEnter.merge(nodeSel);
  const relOf = (d) => (d.isAggregate ? null : relevanceOf(d, maxPriority));
  styleMarks(nodeAll, { relOf, vis, selectedNodeId });

  chooseTabStop(plate, d3Nodes, selectedNodeId);
  const childCount = countChildren(plate.nodes);
  const spoken = (d) =>
    spokenName(d, {
      relevance: relOf(d),
      childCount: childCount.get(d.id) ?? 0,
      ghosts: ghostCounts.get(d.id),
      missesSearch: !matchesSearch(d),
    });
  nodeAll
    .attr("data-node-id", (d) => d.id)
    .attr("tabindex", (d) => (d.id === plate.roverId ? 0 : -1))
    .attr("aria-label", spoken)
    .attr("aria-current", (d) => ((d.node_id ?? d.id) === selectedNodeId ? "true" : null));

  // Handles for the annotation pass, and the page's visibility for it.
  nodeAll.each(function (d) {
    d.marks = {
      label: this.querySelector("text.label"),
      score: this.querySelector("text.score"),
      leader: this.querySelector("line.leader"),
    };
    d.strength = vis(d);
    d.marks.label.setAttribute("opacity", d.strength);
    d.marks.score.setAttribute("opacity", d.strength);
  });

  nodeSel.exit().remove();
}
