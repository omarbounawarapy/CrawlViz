import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { isClosingQuestioned } from "../../test/isClosingQuestioned";
import BlueprintManager from "./BlueprintManager";
import * as api from "./api";
import type { BlueprintFile } from "./blueprintFormat";
import { takeRunHandover } from "./runHandover";

vi.mock("./api");
vi.mock("../config", () => ({ useCrawlCost: () => null }));

const onNavigate = vi.fn();
const blueprint = (topic: string): BlueprintFile => ({
  blueprint_id: "bp",
  id: "run_1",
  target_topic: topic,
  seeds: [{ url: "https://example.org/a", domain: "https://example.org" }],
  domains: { example: { base_url: "https://example.org", link_selector: ".//a" } },
  scoring: { strategy: "TOPICAL", params: { scoring_type: "groq", model_information: "m" } },
  expansion: { style: "rich", num_descriptions: 5, llm_type: "groq", llm_model: "m" },
  extraction: { mode: "document", fields: { title: { selector: "//h1", type: "scalar", export_type: "text" } } },
  stop_conditions: { max_nodes: 10, max_depth: 2, max_duration: 1000, no_progress_timeout: 1000, stop_url: "" },
});
const open = async (name: string) => {
  fireEvent.click(await screen.findByRole("button", { name }));
};
const topic = () => screen.findByLabelText<HTMLInputElement>(/^Target topic/);
const click = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
};

describe("BlueprintManager", () => {
  beforeEach(() => {
    vi.mocked(api.fetchProviderModels).mockImplementation((provider) => Promise.resolve({ provider, models: [] }));
    vi.mocked(api.fetchTemplates).mockResolvedValue({ templates: ["one.json", "two.json"] });
    vi.mocked(api.fetchTemplate).mockImplementation((name) =>
      Promise.resolve({ content: blueprint(`topic of ${name}`) }),
    );
    vi.mocked(api.createTemplate).mockResolvedValue({});
    vi.mocked(api.updateTemplate).mockResolvedValue({});
    vi.mocked(api.deleteTemplate).mockResolvedValue({});
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("saves an edited blueprint", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    fireEvent.change(await topic(), { target: { value: "tea" } });
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    click("Save");
    await waitFor(() => {
      expect(api.updateTemplate).toHaveBeenCalledWith("one.json", expect.objectContaining({ target_topic: "tea" }));
    });
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(screen.queryByText("Unsaved changes")).toBeNull();
  });

  it("counts a blueprint as changed only after an edit", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    await topic();
    expect(screen.queryByText("Unsaved changes")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "JSON" }));
    fireEvent.click(screen.getByRole("tab", { name: "Form" }));
    expect(screen.queryByText("Unsaved changes")).toBeNull();
  });

  it("takes the time limits in seconds and says how long that is", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    await topic();
    click(/^5\s*Limits$/);
    expect(screen.getByLabelText<HTMLInputElement>(/^Max duration \(seconds\)/).value).toBe("1000");
    expect(screen.getAllByText(/16m 40s/)).toHaveLength(2);
  });

  it("asks before leaving unsaved edits", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    fireEvent.change(await topic(), { target: { value: "tea" } });
    await open("two.json");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    click("Keep editing");
    expect((await topic()).value).toBe("tea");
    await open("two.json");
    click("Discard changes");
    await waitFor(async () => {
      expect((await topic()).value).toBe("topic of two.json");
    });
  });

  it("keeps unsaved edits while another page is open, and says they are not saved", async () => {
    const { unmount } = render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    fireEvent.change(await topic(), { target: { value: "tea" } });
    unmount();
    expect(isClosingQuestioned()).toBe(true);

    render(<BlueprintManager onNavigate={onNavigate} />);
    expect((await topic()).value).toBe("tea");
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    click("Save");
    await screen.findByText("Saved");
    expect(isClosingQuestioned()).toBe(false);
  });

  it("does not bring back a blueprint that was saved while another page was open", async () => {
    let finish: (reply: unknown) => void = vi.fn();
    vi.mocked(api.updateTemplate).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { unmount } = render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    fireEvent.change(await topic(), { target: { value: "tea" } });
    click("Save");
    unmount();
    finish({});
    await waitFor(() => {
      expect(isClosingQuestioned()).toBe(false);
    });
    render(<BlueprintManager onNavigate={onNavigate} />);
    await screen.findByRole("button", { name: "one.json" });
    expect(screen.queryByLabelText(/^Target topic/)).toBeNull();
  });

  it("has nothing to lose in a new blueprint nobody touched", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await screen.findByRole("button", { name: "one.json" });
    click("New blueprint");
    expect(isClosingQuestioned()).toBe(false);
    await open("one.json");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect((await topic()).value).toBe("topic of one.json");
  });

  it("creates a new blueprint from JSON and lists it", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await screen.findByRole("button", { name: "one.json" });
    click("New blueprint");
    click("Create");
    expect(screen.getByRole("button", { name: "Give the blueprint a file name." })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("File name"), { target: { value: "three" } });
    fireEvent.click(screen.getByRole("tab", { name: "JSON" }));
    fireEvent.change(screen.getByLabelText("Blueprint JSON"), { target: { value: JSON.stringify(blueprint("tea")) } });
    vi.mocked(api.fetchTemplates).mockResolvedValue({ templates: ["one.json", "three.json", "two.json"] });
    click("Create");
    await waitFor(() => {
      expect(api.createTemplate).toHaveBeenCalledWith("three.json", blueprint("tea"));
    });
    expect(await screen.findByRole("button", { name: "three.json" })).toBeTruthy();
    expect(screen.getByText("Created")).toBeTruthy();
  });

  it("opens the step that holds a field with an error", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    fireEvent.change(await topic(), { target: { value: "" } });
    click(/^5\s*Limits$/);
    click("Save");
    click("Target topic is required.");
    expect(await topic()).toBeTruthy();
    expect(api.updateTemplate).not.toHaveBeenCalled();
  });

  it("creates a blueprint once, however often the button is pressed", async () => {
    let finish: (reply: unknown) => void = vi.fn();
    vi.mocked(api.createTemplate).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<BlueprintManager onNavigate={onNavigate} />);
    await screen.findByRole("button", { name: "one.json" });
    click("New blueprint");
    fireEvent.change(screen.getByLabelText("File name"), { target: { value: "three" } });
    fireEvent.click(screen.getByRole("tab", { name: "JSON" }));
    fireEvent.change(screen.getByLabelText("Blueprint JSON"), { target: { value: JSON.stringify(blueprint("tea")) } });
    click("Create");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await act(async () => {
      finish({});
      await Promise.resolve();
    });
    expect(await screen.findByText("Created")).toBeTruthy();
    expect(api.createTemplate).toHaveBeenCalledTimes(1);
  });

  it("says what is wrong with JSON that is not a blueprint", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    await topic();
    fireEvent.click(screen.getByRole("tab", { name: "JSON" }));
    fireEvent.change(screen.getByLabelText("Blueprint JSON"), { target: { value: "[]" } });
    click("Save");
    expect(screen.getByText(/not a valid blueprint: a blueprint is an object/)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Form" }));
    expect(screen.getByText(/Fix it before switching/)).toBeTruthy();
  });

  it("deletes a blueprint and says so", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    await topic();
    click(/^6\s*Review$/);
    click("Delete blueprint");
    vi.mocked(api.fetchTemplates).mockResolvedValue({ templates: ["two.json"] });
    click(/^Confirm delete/);
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "one.json" })).toBeNull();
    });
    expect(screen.getByText("Deleted")).toBeTruthy();
  });

  it("hands a saved blueprint to the Run page", async () => {
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    await topic();
    click(/^6\s*Review$/);
    click("Run this blueprint");
    expect(onNavigate).toHaveBeenCalledWith("run");
    expect(takeRunHandover()).toBe("one.json");
  });

  it("says why a blueprint did not open", async () => {
    vi.mocked(api.fetchTemplate).mockRejectedValue(new Error("The file is not valid JSON."));
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    expect(await screen.findByText("The file is not valid JSON.")).toBeTruthy();
  });

  it("shows the blueprint clicked last, whichever answers first", async () => {
    const answers = new Map<string, (blueprint: BlueprintFile) => void>();
    vi.mocked(api.fetchTemplate).mockImplementation(
      (name) =>
        new Promise((resolve) => {
          answers.set(name, resolve);
        }),
    );
    render(<BlueprintManager onNavigate={onNavigate} />);
    await open("one.json");
    await open("two.json");
    await act(async () => {
      answers.get("two.json")?.(blueprint("second"));
      await Promise.resolve();
    });
    await act(async () => {
      answers.get("one.json")?.(blueprint("first"));
      await Promise.resolve();
    });
    expect((await topic()).value).toBe("second");
  });
});
