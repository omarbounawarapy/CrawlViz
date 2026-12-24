import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../shared/api";
import { axeViolations } from "../../test/axe";
import { loadSettings } from "../config";
import { changeCrawlSettings, fetchCrawlSettings } from "./api";
import { LiveSettingsDrawer } from "./LiveSettingsDrawer";

vi.mock("./api", () => ({ fetchCrawlSettings: vi.fn(), changeCrawlSettings: vi.fn() }));
vi.mock("../config", async (original) => ({ ...(await original<object>()), loadSettings: vi.fn() }));

const number = (title: string, apply: string) => ({
  type: "number",
  title,
  minimum: 0,
  ui_section: "Fetch",
  ui_unit: "s",
  ui_apply: apply,
});
const SCHEMA = {
  properties: {
    fetch: {
      type: "object",
      properties: { min_delay: number("Min delay", "live"), timeout: number("Timeout", "next_run") },
    },
  },
};
const SAVED = { fetch: { min_delay: 1, timeout: 20 } };

const onClose = vi.fn();
const delay = () => screen.findByLabelText("Min delay");
const delayValue = async () => ((await delay()) as HTMLInputElement).value;
const isDisabled = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name }).disabled;
const change = async (value: string) => {
  const input = await delay();
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const press = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
};

describe("LiveSettingsDrawer", () => {
  beforeEach(() => {
    vi.mocked(loadSettings).mockResolvedValue({ schema: SCHEMA, saved: SAVED, defaults: SAVED });
    vi.mocked(fetchCrawlSettings).mockResolvedValue({ crawlId: "crawl_1", values: { fetch: { min_delay: 2 } } });
    vi.mocked(changeCrawlSettings).mockResolvedValue({ changes: [], persisted: false });
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("shows only what a running crawl can take, with the values of this crawl", async () => {
    const { container } = render(<LiveSettingsDrawer onClose={onClose} />);
    expect(document.activeElement?.id).toBe("live-settings-title");
    expect(await delayValue()).toBe("2");
    expect(document.activeElement?.id).toBe("live-settings-title");
    expect(screen.queryByLabelText("Timeout")).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each([
    ["This run only", false, /saved settings are unchanged/],
    ["This run and future runs", true, /saved for future runs/],
  ])("sends the change for %s", async (name, persist, said) => {
    render(<LiveSettingsDrawer onClose={onClose} />);
    await delay();
    expect(isDisabled(name)).toBe(true);
    await change("3");
    press(name);
    await screen.findByText(said);
    expect(changeCrawlSettings).toHaveBeenCalledWith("crawl_1", { fetch: { min_delay: 3 } }, persist);
    expect(await delayValue()).toBe("3");
    expect(isDisabled(name)).toBe(true);
  });

  it("shows why a value was refused beside its field, and keeps the value", async () => {
    vi.mocked(changeCrawlSettings).mockRejectedValue(
      new ApiError("Input should be at most 60", { status: 422, field: "fetch.min_delay" }),
    );
    render(<LiveSettingsDrawer onClose={onClose} />);
    await change("90");
    press("This run only");
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("Input should be at most 60");
    });
    expect(await delayValue()).toBe("90");
  });

  it("gives the focus back to what opened it", async () => {
    const opener = document.body.appendChild(document.createElement("button"));
    opener.focus();
    const { unmount } = render(<LiveSettingsDrawer onClose={onClose} />);
    await delay();
    expect(document.activeElement).not.toBe(opener);
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("says so when no crawl is running", async () => {
    vi.mocked(fetchCrawlSettings).mockResolvedValue(null);
    render(<LiveSettingsDrawer onClose={onClose} />);
    await screen.findByText(/No crawl is running/);
    expect(screen.queryByRole("button", { name: "This run only" })).toBeNull();
  });
});
