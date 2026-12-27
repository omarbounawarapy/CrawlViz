import { lazy, type ComponentType, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import PageSlot from "./PageSlot";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PageSlot", () => {
  it("says the page is loading until its download arrives", async () => {
    let arrive: (page: { default: ComponentType }) => void = () => undefined;
    const Page = lazy(
      () =>
        new Promise<{ default: ComponentType }>((resolve) => {
          arrive = resolve;
        }),
    );
    render(
      <PageSlot section="data">
        <Page />
      </PageSlot>,
    );
    expect(screen.getByRole("status").textContent).toBe("Loading the page…");
    arrive({ default: () => <h1>Extracted data</h1> });
    expect(await screen.findByRole("heading", { name: "Extracted data" })).toBeTruthy();
    expect(screen.queryByText("Loading the page…")).toBeNull();
  });

  it("a failed download leaves the shell, and another section still opens", async () => {
    vi.spyOn(console, "error").mockReturnValue(undefined);
    const Broken = lazy<ComponentType>(() => Promise.reject(new Error("Failed to fetch the page")));
    const shell = (section: string, page: ReactNode) => (
      <>
        <nav>Sections</nav>
        <PageSlot section={section}>{page}</PageSlot>
      </>
    );
    const { rerender } = render(shell("data", <Broken />));
    expect((await screen.findByRole("alert")).textContent).toContain("Something went wrong");
    expect(screen.getByText("Sections")).toBeTruthy();
    rerender(shell("run", <h1>Run a crawl</h1>));
    expect(screen.getByRole("heading", { name: "Run a crawl" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
