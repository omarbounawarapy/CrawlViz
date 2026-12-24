import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { axeViolations, orphanLabels } from "../../test/axe";
import GraphControls, { type GraphControlsProps } from "./GraphControls";

function controls(changes: Partial<GraphControlsProps> = {}) {
  const props: GraphControlsProps = {
    showCandidates: true,
    onToggleCandidates: vi.fn(),
    candidateCount: 1200,
    search: "",
    onSearch: vi.fn(),
    fold: { folded: true, shown: 300, total: 3000, onToggle: vi.fn() },
    matches: 0,
    annotation: null,
    ...changes,
  };
  return { props, ...render(<GraphControls {...props} />) };
}

it("finds a page by its URL and says how many match", () => {
  const { props } = controls({ search: "tea", matches: 1 });
  expect(screen.getByRole("status").textContent).toBe("1 page matches");
  fireEvent.change(screen.getByRole("searchbox", { name: "Find a page by URL" }), { target: { value: "teapot" } });
  expect(props.onSearch).toHaveBeenCalledWith("teapot");
});

it("shows or hides the skipped links", () => {
  const { props } = controls();
  fireEvent.click(screen.getByRole("checkbox", { name: "Show 1,200 links the crawler skipped" }));
  expect(props.onToggleCandidates).toHaveBeenCalledWith(false);
});

it("folds a large graph and says how much of it is drawn", () => {
  const { props } = controls();
  expect(screen.getByText(/Showing the 300 most important of 3,000 pages/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(props.fold?.onToggle).toHaveBeenCalled();
});

it("leaves out what a small graph with nothing skipped does not need", () => {
  controls({ fold: null, candidateCount: 0 });
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

it("has no axe violations or orphan labels", async () => {
  const { container } = controls({ annotation: "page-notes" });
  expect(orphanLabels(container)).toEqual([]);
  expect(await axeViolations(container)).toEqual([]);
});
