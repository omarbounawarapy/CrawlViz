import { AGGREGATE_IMPORTANCE } from "./graphConstants";
import { depthsOf, importanceOf, relevanceOf } from "./foldView";
import { aspectOf, radialTreeTargets } from "./layout";

/** Brings the plate's pages and links in step with the view, and gives each page its place in the tree. */
export function layoutPages(plate, svgEl, { vNodes, vEdges, maxPriority }) {
  // Scrubbing the replay (or folding) removes nodes from the view: drop them from the
  // simulation too, or they linger on the plate, unconnected, as scattered strays.
  for (const id of Array.from(plate.nodes.keys())) {
    if (!vNodes.has(id)) plate.nodes.delete(id);
  }
  Array.from(vNodes.values()).forEach((n) => {
    const known = plate.nodes.get(n.node_id);
    if (known) {
      Object.assign(known, n);
      return;
    }
    // A new page appears beside the page it was found on, so the graph grows outward
    // from its parent instead of flying in from the corner of the canvas.
    const parent = n.parent_id ? plate.nodes.get(n.parent_id) : null;
    const seeded =
      parent && Number.isFinite(parent.x)
        ? { x: parent.x + (Math.random() - 0.5) * 30, y: parent.y + (Math.random() - 0.5) * 30 }
        : {};
    plate.nodes.set(n.node_id, { id: n.node_id, ...n, ...seeded });
  });
  const d3Nodes = Array.from(plate.nodes.values());
  const aspect = aspectOf(svgEl.clientWidth, svgEl.clientHeight);
  const targets = radialTreeTargets(vNodes, aspect);
  plate.center = { ...plate.center, aspect };
  const depths = depthsOf(vNodes);
  d3Nodes.forEach((n) => {
    const t = targets.get(n.id);
    if (t) {
      n.tx = t.x;
      n.ty = t.y;
    }
    n.imp = n.isAggregate ? AGGREGATE_IMPORTANCE : importanceOf(n, depths.get(n.id) ?? 0, maxPriority);
    n.__rel = n.isAggregate ? null : relevanceOf(n, maxPriority);
  });

  const d3Links = [];
  for (const e of vEdges) {
    const [src, tgt] = e.split("→");
    const source = plate.nodes.get(src),
      target = plate.nodes.get(tgt);
    if (source && target) d3Links.push({ source, target, id: e });
  }
  plate.links = d3Links;
}
