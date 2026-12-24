import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { axeViolations } from "../../../test/axe";
import { TabPanel, Tabs } from "./Tabs";

afterEach(cleanup);

const OPTIONS = [
  ["a", "Alpha"],
  ["b", "Beta"],
  ["c", "Gamma"],
] as const;

function renderTabs(value: "a" | "b" | "c" = "a") {
  const onChange = vi.fn();
  const view = render(
    <>
      <Tabs id="t" label="Letters" value={value} options={OPTIONS} onChange={onChange} />
      <TabPanel tabsId="t" value={value}>
        The letter
      </TabPanel>
    </>,
  );
  return { ...view, onChange };
}

const tab = (name: string) => screen.getByRole("tab", { name });

describe("Tabs", () => {
  it("names the panel after the selected tab", async () => {
    const { container } = renderTabs("b");
    expect(screen.getByRole("tabpanel", { name: "Beta" }).id).toBe(tab("Beta").getAttribute("aria-controls"));
    expect(await axeViolations(container)).toEqual([]);
  });

  it("moves to the next tab with ArrowRight and focuses it", () => {
    const { onChange } = renderTabs("a");
    fireEvent.keyDown(tab("Alpha"), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("b");
    expect(document.activeElement).toBe(tab("Beta"));
  });

  it("wraps from the first tab to the last with ArrowLeft", () => {
    const { onChange } = renderTabs("a");
    fireEvent.keyDown(tab("Alpha"), { key: "ArrowLeft" });
    expect(onChange).toHaveBeenCalledWith("c");
  });

  it("ignores other keys and keeps only the selected tab in the tab order", () => {
    const { onChange } = renderTabs("b");
    fireEvent.keyDown(tab("Beta"), { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(tab("Beta").getAttribute("tabindex")).toBe("0");
    expect(tab("Alpha").getAttribute("tabindex")).toBe("-1");
  });
});
