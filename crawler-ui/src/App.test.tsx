import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import App from "./App";

// jsdom has no real WebSocket transport; this fake never connects, which is
// fine for a smoke test -- useCrawlStream should degrade to "CONNECTING"
// without throwing, exactly like a real socket that hasn't opened yet.
class FakeWebSocket {
  readyState = 0;
  close() {
    this.readyState = 3;
  }
}

beforeEach(() => {
  window.location.hash = "";
  vi.stubGlobal("WebSocket", FakeWebSocket);
});

describe("App — smoke render", () => {
  it("lands on the graph with an empty state and the timeline dock", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: /No crawl to show yet/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Load a synthetic sample" })).toBeTruthy();
    expect(screen.getByLabelText("Replay position")).toBeTruthy();
    cleanup();
  });

  // A page's code is loaded for real here, which takes seconds on a busy machine.
  const PAGE_LOAD_MS = 20_000;

  // The heading each page shows once its own download has arrived.
  const pages = {
    Run: "Run a crawl",
    Blueprints: "Blueprints",
    Data: "Extracted data",
    Config: "Configuration",
    Benchmark: "Benchmark",
  };
  for (const [label, heading] of Object.entries(pages)) {
    it(`opens ${label} on demand, behind a loading note`, async () => {
      render(<App />);
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(screen.getByRole("button", { name: label }).getAttribute("aria-current")).toBe("page");
      expect(await screen.findByRole("heading", { level: 1, name: heading }, { timeout: PAGE_LOAD_MS })).toBeTruthy();
      expect(screen.queryByText("Loading the page…")).toBeNull();
      cleanup();
    });
  }

  it("Measurements drawer opens the overview and pipeline panels", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Measurements" }));
    expect(screen.getByLabelText("Measurements")).toBeTruthy();
    expect(screen.getByText(/What is this crawl doing right now/)).toBeTruthy();
    cleanup();
  });

  it("the sample opens no live feed and offers no Stop for a crawl it is not", async () => {
    const opened = vi.fn();
    vi.stubGlobal(
      "WebSocket",
      class extends FakeWebSocket {
        constructor() {
          super();
          opened();
        }
      },
    );
    render(<App />);
    opened.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Load a synthetic sample" }));
    expect(screen.getByText("Sample playback")).toBeTruthy();
    await waitFor(
      () => {
        expect(document.querySelector("g.node-group")).not.toBeNull();
      },
      { timeout: 5000 },
    );
    expect(opened).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Stop crawl" })).toBeNull();
    cleanup();
  });

  it("the events list expands from the timeline dock", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Show events" }));
    expect(screen.getByRole("button", { name: "Hide events" })).toBeTruthy();
    cleanup();
  });

  it("legacy #/overview links open the graph with the drawer", () => {
    window.location.hash = "#/overview";
    render(<App />);
    expect(screen.getByLabelText("Measurements")).toBeTruthy();
    cleanup();
  });
});
