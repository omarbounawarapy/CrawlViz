import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { axeViolations } from "../../../test/axe";
import { LongList } from "./LongList";

afterEach(cleanup);

const ROW_PX = 20;

function list(count: number, shownRow: number | null = null) {
  return (
    <LongList label="Events" count={count} rowHeightRem={ROW_PX / 16} shownRow={shownRow}>
      {(index) => <button type="button">Event {index}</button>}
    </LongList>
  );
}

const drawn = () => screen.getAllByRole("button").map((button) => Number(button.textContent.slice("Event ".length)));

function scrollTo(container: HTMLElement, top: number) {
  const scroller = container.firstElementChild as HTMLElement;
  scroller.scrollTop = top;
  fireEvent.scroll(scroller);
}

describe("LongList", () => {
  it("draws the rows in view out of thousands, each with its place in the whole", async () => {
    const { container } = render(list(10_000));
    expect(drawn().length).toBeLessThan(50);
    scrollTo(container, 5000 * ROW_PX);
    expect(drawn()).toContain(5000);
    expect(drawn()).not.toContain(0);
    const row = screen.getByText("Event 5000").closest("li");
    expect([row?.getAttribute("aria-posinset"), row?.getAttribute("aria-setsize")]).toEqual(["5001", "10000"]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("keeps the focused row when it is scrolled away", () => {
    const { container } = render(list(10_000));
    const button = screen.getByText("Event 3");
    button.focus();
    scrollTo(container, 5000 * ROW_PX);
    expect(document.activeElement).toBe(button);
    expect(drawn()).toEqual(expect.arrayContaining([3, 5000]));
  });

  it("brings the shown row into view as it changes", () => {
    const { rerender } = render(list(10_000, 9_999));
    expect(drawn()).toContain(9_999);
    rerender(list(10_000, 40));
    expect(drawn()).toContain(40);
    expect(drawn()).not.toContain(9_999);
  });

  it("draws the end of a list that got shorter, and nothing for an empty one", () => {
    const { container, rerender } = render(list(10_000));
    scrollTo(container, 9_000 * ROW_PX);
    rerender(list(100));
    expect(drawn()).toContain(99);
    rerender(list(0));
    expect(screen.queryAllByRole("button")).toEqual([]);
  });
});
