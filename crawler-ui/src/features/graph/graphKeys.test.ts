import { describe, expect, it, vi } from "vitest";
import { handleZoomKey, pageForKey } from "./graphKeys";

// A seed with three children around it, at the angles their tx and ty give.
const pages = new Map(
  [
    { id: "seed", parent_id: null, tx: 0, ty: 0 },
    { id: "south", parent_id: "seed", tx: 0, ty: 10 },
    { id: "north", parent_id: "seed", tx: 0, ty: -10 },
    { id: "east", parent_id: "seed", tx: 10, ty: 0 },
  ].map((page) => [page.id, page]),
);
const from = (id, key) => pageForKey(pages, key, pages.get(id));

describe("pageForKey", () => {
  it("goes up to the parent and down to the first child", () => {
    expect(from("east", "ArrowUp").id).toBe("seed");
    expect(from("seed", "ArrowDown").id).toBe("north");
  });

  it("walks the siblings around the plate and wraps", () => {
    expect(from("north", "ArrowRight").id).toBe("east");
    expect(from("south", "ArrowRight").id).toBe("north");
    expect(from("north", "ArrowLeft").id).toBe("south");
  });

  it("returns to the seed on Home", () => {
    expect(from("south", "Home").id).toBe("seed");
  });

  it("has nowhere to go past the ends of the tree", () => {
    expect(from("seed", "ArrowUp")).toBeNull();
    expect(from("east", "ArrowDown")).toBeNull();
    expect(from("seed", "ArrowLeft")).toBeNull();
  });

  it("leaves other keys alone", () => {
    expect(from("seed", "Tab")).toBeUndefined();
  });
});

describe("handleZoomKey", () => {
  const press = (event, selectedId = null) => {
    const plate = { selectedId, zoomBy: vi.fn(), fit: vi.fn(), focusOn: vi.fn() };
    const preventDefault = vi.fn();
    handleZoomKey({ target: document.body, preventDefault, ...event }, plate);
    return { plate, preventDefault };
  };

  it("steps in and out by the same factor", () => {
    const [[zoomIn]] = press({ key: "+" }).plate.zoomBy.mock.calls;
    const [[zoomOut]] = press({ key: "-" }).plate.zoomBy.mock.calls;
    expect(zoomIn).toBeGreaterThan(1);
    expect(zoomIn * zoomOut).toBeCloseTo(1);
  });

  it("fits on 0 and centres on the selection with F", () => {
    expect(press({ key: "0" }).plate.fit).toHaveBeenCalled();
    expect(press({ key: "f" }, "east").plate.focusOn).toHaveBeenCalledWith("east");
  });

  it("leaves F to the browser when nothing is selected", () => {
    const { plate, preventDefault } = press({ key: "f" });
    expect(plate.focusOn).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it("ignores browser shortcuts and typing", () => {
    expect(press({ key: "0", ctrlKey: true }).plate.fit).not.toHaveBeenCalled();
    expect(press({ key: "0", target: document.createElement("input") }).plate.fit).not.toHaveBeenCalled();
  });
});
