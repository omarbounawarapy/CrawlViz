import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { checkModelConnection, fetchProviderModels } from "./api";
import { blueprintToForm } from "./blueprintForm";
import { DEFAULT_BLUEPRINT } from "./blueprintFormat";
import RelevanceStep from "./RelevanceStep";

vi.mock("./api", () => ({ checkModelConnection: vi.fn(), fetchProviderModels: vi.fn() }));

const model = (id, extra) => ({
  id,
  name: null,
  context_tokens: null,
  usd_per_million_input: null,
  usd_per_million_output: null,
  ...extra,
});

function Step({ scoringType }) {
  const [form, setForm] = useState({ ...blueprintToForm(DEFAULT_BLUEPRINT), scoringType, llmType: "" });
  return <RelevanceStep form={form} set={(p) => setForm((f) => ({ ...f, ...p }))} errorFor={() => undefined} />;
}
const offered = () => [...document.querySelectorAll("#bp-scoring-model-models option")].map((o) => o.value);

afterEach(cleanup);

describe("choosing a model", () => {
  it("offers what the provider lists, with its price", async () => {
    fetchProviderModels.mockResolvedValue({
      provider: "groq",
      models: [model("a/one", { usd_per_million_input: 0.8, usd_per_million_output: 1.6 }), model("a/two")],
    });
    render(<Step scoringType="groq" />);
    await screen.findByText(/pick from the 2 models groq offers/);
    expect(offered()).toEqual(["a/one", "a/two"]);
    expect(document.querySelector("option[value='a/one']").textContent).toMatch(/0\.8.*1\.6/);
  });

  it("does not offer one provider's models for another", async () => {
    fetchProviderModels.mockImplementation((provider) =>
      provider === "groq" ? Promise.resolve({ provider, models: [model("a/one")] }) : new Promise(() => {}),
    );
    render(<Step scoringType="groq" />);
    await screen.findByText(/pick from the 1 model groq offers/);
    fireEvent.change(screen.getByLabelText(/^Scoring provider/), { target: { value: "openai" } });
    await screen.findByText(/Loading the models openai offers/);
    expect(offered()).toEqual([]);
  });

  it("says why there is no list, and a name can still be typed", async () => {
    fetchProviderModels.mockRejectedValue(new Error("Add a key for it first."));
    render(<Step scoringType="openai" />);
    await screen.findByText("Add a key for it first.");
    const input = screen.getByLabelText(/^Scoring model/);
    fireEvent.change(input, { target: { value: "gpt-x" } });
    expect(input.value).toBe("gpt-x");
  });

  it("asks nothing for a provider it does not know", () => {
    fetchProviderModels.mockClear();
    render(<Step scoringType="gro" />);
    expect(fetchProviderModels).not.toHaveBeenCalled();
  });
});

describe("a model on this machine", () => {
  it("is chosen for both uses at once, and says when no server answers", async () => {
    fetchProviderModels.mockRejectedValue(new Error("could not be listed"));
    render(<Step scoringType="groq" />);
    fireEvent.click(screen.getByRole("button", { name: "Use a model on this machine" }));
    expect(screen.getByLabelText(/^Scoring provider/).value).toBe("local");
    expect(screen.getByLabelText(/^LLM backend/).value).toBe("local");
    expect(await screen.findAllByText(/No local server answers yet/)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Use a model on this machine" })).toBeNull();
  });

  it("is tested, and the answer goes away with another choice", async () => {
    fetchProviderModels.mockRejectedValueOnce(new Error("no server yet"));
    fetchProviderModels.mockResolvedValue({ provider: "local", models: [model("qwen3:8b")] });
    checkModelConnection.mockResolvedValue({
      ok: false,
      problem: "model_missing",
      message: "With Ollama, get it with: ollama pull m",
      latency_ms: 12,
    });
    render(<Step scoringType="local" />);
    fireEvent.change(screen.getByLabelText(/^Scoring model/), { target: { value: "m" } });
    fireEvent.click(screen.getByRole("button", { name: "Test the scoring model" }));
    await screen.findByText(/ollama pull m/);
    expect(checkModelConnection).toHaveBeenCalledWith("local", "m");
    await screen.findByText(/pick from the 1 model your local server offers/);
    fireEvent.change(screen.getByLabelText(/^Scoring model/), { target: { value: "qwen3:8b" } });
    expect(screen.queryByText(/ollama pull m/)).toBeNull();
  });

  it("says when the test itself fails", async () => {
    checkModelConnection.mockRejectedValue(new Error("CrawlViz runs offline, so no model is asked."));
    render(<Step scoringType="groq" />);
    fireEvent.change(screen.getByLabelText(/^Scoring model/), { target: { value: "m" } });
    fireEvent.click(screen.getByRole("button", { name: "Test the scoring model" }));
    await screen.findByText(/runs offline/);
  });
});
