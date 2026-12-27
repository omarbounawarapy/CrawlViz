import { describe, expect, it } from "vitest";
import { LabelRoom } from "./labelRoom";

const box = (left: number, top: number, width = 40, height = 12) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe("room for writing", () => {
  it("is not over another page, but may touch the page it belongs to", () => {
    const room = new LabelRoom();
    room.addPage("a", { x: 100, y: 100 }, 10);
    expect(room.linksUnder(box(95, 95), "b")).toBeNull();
    expect(room.linksUnder(box(95, 95), "a")).toBe(0);
    expect(room.linksUnder(box(111, 95), "b")).toBe(0);
  });

  it("is not within a hair of other writing", () => {
    const room = new LabelRoom();
    room.take(box(0, 0));
    expect(room.linksUnder(box(42, 0), "a")).toBeNull();
    expect(room.linksUnder(box(44, 0), "a")).toBe(0);
  });

  it("counts the links it would cover, but not those of its own page", () => {
    const room = new LabelRoom();
    room.addLinkPoint(["a", "b"], { x: 10, y: 5 });
    room.addLinkPoint(["b", "c"], { x: 20, y: 5 });
    room.addLinkPoint(["b", "c"], { x: 200, y: 5 });
    expect(room.linksUnder(box(0, 0), "a")).toBe(1);
    expect(room.linksUnder(box(0, 0), "d")).toBe(2);
  });

  it("sees a page that reaches in from a neighbouring cell", () => {
    const room = new LabelRoom();
    room.addPage("a", { x: 60, y: 10 }, 20);
    expect(room.linksUnder(box(70, 5), "b")).toBeNull();
  });
});
