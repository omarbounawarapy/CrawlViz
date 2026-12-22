import { ZOOM_STEP } from "./graphConstants";

/** The page an arrow key or Home leads to from page `d`: null when there is none, undefined for any other key. */
export function pageForKey(map, key, d) {
  const angle = (n) => Math.atan2(n.ty ?? 0, n.tx ?? 0);
  const kids = (id) => [...map.values()].filter((n) => n.parent_id === id).sort((a, b) => angle(a) - angle(b));
  if (key === "ArrowUp") return (d.parent_id ? map.get(d.parent_id) : null) ?? null;
  if (key === "ArrowDown") return kids(d.id)[0] ?? null;
  if (key === "ArrowLeft" || key === "ArrowRight") {
    // Siblings are ordered around the plate.
    const sibs = d.parent_id ? kids(d.parent_id) : [...map.values()].filter((n) => !n.parent_id);
    const i = sibs.findIndex((n) => n.id === d.id);
    return sibs.length > 1 ? sibs[(i + (key === "ArrowRight" ? 1 : -1) + sibs.length) % sibs.length] : null;
  }
  if (key === "Home") return [...map.values()].find((n) => !n.parent_id) ?? null;
  return undefined;
}

const isTyping = (el) =>
  !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

/** + and - step the zoom, 0 fits the plate, F centres on the selection; never while typing. */
export function handleZoomKey(event, plate) {
  if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
  const { key } = event;
  let act = null;
  if (key === "+" || key === "=") act = () => plate.zoomBy(ZOOM_STEP);
  else if (key === "-" || key === "_") act = () => plate.zoomBy(1 / ZOOM_STEP);
  else if (key === "0") act = () => plate.fit();
  else if ((key === "f" || key === "F") && plate.selectedId) act = () => plate.focusOn(plate.selectedId);
  if (!act) return;
  event.preventDefault();
  act();
}
