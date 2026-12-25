import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import BlueprintManager from "./BlueprintManager";
import * as api from "./api";

vi.mock("./api", () => ({
  fetchProviderModels: vi.fn((provider) => Promise.resolve({ provider, models: [] })),
  fetchTemplates: vi.fn(),
  fetchTemplate: vi.fn(),
  createTemplate: vi.fn(),
  updateTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
}));
vi.mock("../config", () => ({ useCrawlCost: () => null }));

const blueprint = (topic) => ({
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
const open = async (name) => fireEvent.click(await screen.findByRole("button", { name }));
const topic = () => screen.findByLabelText(/^Target topic/);
const click = (name) => fireEvent.click(screen.getByRole("button", { name }));

describe("BlueprintManager", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn(); // jsdom has none
    api.fetchTemplates.mockResolvedValue({ templates: ["one.json", "two.json"] });
    api.fetchTemplate.mockImplementation((name) => Promise.resolve({ content: blueprint(`topic of ${name}`) }));
    api.createTemplate.mockResolvedValue({});
    api.updateTemplate.mockResolvedValue({});
    api.deleteTemplate.mockResolvedValue({});
  });
  afterEach(() => {
    vi.resetAllMocks();
    delete Element.prototype.scrollIntoView;
  });

  it("saves an edited blueprint", async () => {
    render(<BlueprintManager />);
    await open("one.json");
    fireEvent.change(await topic(), { target: { value: "tea" } });
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    click("Save");
    await waitFor(() =>
      expect(api.updateTemplate).toHaveBeenCalledWith("one.json", expect.objectContaining({ target_topic: "tea" })),
    );
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(screen.queryByText("Unsaved changes")).toBeNull();
  });

  it("counts a blueprint as changed only after an edit", async () => {
    render(<BlueprintManager />);
    await open("one.json");
    await topic();
    expect(screen.queryByText("Unsaved changes")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "JSON" }));
    fireEvent.click(screen.getByRole("tab", { name: "Form" }));
    expect(screen.queryByText("Unsaved changes")).toBeNull();
  });

  it("takes the time limits in seconds and says how long that is", async () => {
    render(<BlueprintManager />);
    await open("one.json");
    await topic();
    click(/^5\s*Limits$/);
    expect(screen.getByLabelText(/^Max duration \(seconds\)/).value).toBe("1000");
    expect(screen.getAllByText(/16m 40s/)).toHaveLength(2);
  });

  it("asks before leaving unsaved edits", async () => {
    render(<BlueprintManager />);
    await open("one.json");
    fireEvent.change(await topic(), { target: { value: "tea" } });
    await open("two.json");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    click("Keep editing");
    expect((await topic()).value).toBe("tea");
    await open("two.json");
    click("Discard changes");
    await waitFor(async () => expect((await topic()).value).toBe("topic of two.json"));
  });

  it("creates a new blueprint from JSON and lists it", async () => {
    render(<BlueprintManager />);
    await screen.findByRole("button", { name: "one.json" });
    click("New blueprint");
    click("Create");
    expect(screen.getByRole("button", { name: "Give the blueprint a file name." })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("File name"), { target: { value: "three" } });
    fireEvent.click(screen.getByRole("tab", { name: "JSON" }));
    fireEvent.change(screen.getByLabelText("Blueprint JSON"), { target: { value: JSON.stringify(blueprint("tea")) } });
    api.fetchTemplates.mockResolvedValue({ templates: ["one.json", "three.json", "two.json"] });
    click("Create");
    await waitFor(() => expect(api.createTemplate).toHaveBeenCalledWith("three.json", blueprint("tea")));
    expect(await screen.findByRole("button", { name: "three.json" })).toBeTruthy();
    expect(screen.getByText("Created")).toBeTruthy();
  });

  it("opens the step that holds a field with an error", async () => {
    render(<BlueprintManager />);
    await open("one.json");
    fireEvent.change(await topic(), { target: { value: "" } });
    click(/^5\s*Limits$/);
    click("Save");
    click("Target topic is required.");
    expect(await topic()).toBeTruthy();
    expect(api.updateTemplate).not.toHaveBeenCalled();
  });

  it("creates a blueprint once, however often the button is pressed", async () => {
    let finish;
    api.createTemplate.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<BlueprintManager />);
    await screen.findByRole("button", { name: "one.json" });
    click("New blueprint");
    fireEvent.change(screen.getByLabelText("File name"), { target: { value: "three" } });
    fireEvent.click(screen.getByRole("tab", { name: "JSON" }));
    fireEvent.change(screen.getByLabelText("Blueprint JSON"), { target: { value: JSON.stringify(blueprint("tea")) } });
    click("Create");
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await act(async () => finish({}));
    expect(await screen.findByText("Created")).toBeTruthy();
    expect(api.createTemplate).toHaveBeenCalledTimes(1);
  });

  it("says what is wrong with JSON that is not a blueprint", async () => {
    render(<BlueprintManager />);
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
    render(<BlueprintManager />);
    await open("one.json");
    await topic();
    click(/^6\s*Review$/);
    click("Delete blueprint");
    api.fetchTemplates.mockResolvedValue({ templates: ["two.json"] });
    click(/^Confirm delete/);
    await waitFor(() => expect(screen.queryByRole("button", { name: "one.json" })).toBeNull());
    expect(screen.getByText("Deleted")).toBeTruthy();
  });

  it("says why a blueprint did not open", async () => {
    api.fetchTemplate.mockRejectedValue(new Error("The file is not valid JSON."));
    render(<BlueprintManager />);
    await open("one.json");
    expect(await screen.findByText("The file is not valid JSON.")).toBeTruthy();
  });

  it("shows the blueprint clicked last, whichever answers first", async () => {
    const answers = {};
    api.fetchTemplate.mockImplementation((name) => new Promise((resolve) => (answers[name] = resolve)));
    render(<BlueprintManager />);
    await open("one.json");
    await open("two.json");
    await act(async () => answers["two.json"](blueprint("second")));
    await act(async () => answers["one.json"](blueprint("first")));
    expect((await topic()).value).toBe("second");
  });
});
