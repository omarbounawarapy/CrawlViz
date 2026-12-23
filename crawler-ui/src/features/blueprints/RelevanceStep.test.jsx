import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { fetchProviderModels } from "./api";
import { blueprintToForm, DEFAULT_BLUEPRINT } from "./blueprintModel";
import RelevanceStep from "./RelevanceStep";

vi.mock("./api", () => ({ fetchProviderModels: vi.fn() }));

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
