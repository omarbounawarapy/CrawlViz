import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import * as api from "../api";
import ProviderTable from "./ProviderTable";

vi.mock("../api");

const ENDPOINTS = { groq: "https://api.groq.com/x", openai: "https://api.openai.com/y", local: "http://localhost/z" };

describe("providers table", () => {
  it("shows each provider's URL, models and stored keys", async () => {
    vi.mocked(api.fetchProviders).mockResolvedValue({
      groq: { models: ["openai/gpt-oss-120b"], keys: 2, needs_key: true },
      openai: { models: [], keys: 0, needs_key: true },
      local: { models: [], keys: 0, needs_key: false },
    });
    render(<ProviderTable endpoints={ENDPOINTS} />);
    expect(await screen.findByRole("row", { name: /groq .*\/x openai\/gpt-oss-120b 2 stored/ })).toBeTruthy();
    expect(screen.getByRole("row", { name: /openai .*\/y None yet No key stored/ })).toBeTruthy();
    expect(screen.getByRole("row", { name: /local .*\/z None yet Not needed/ })).toBeTruthy();
  });

  it("keeps the URLs when the backend does not say what is stored", async () => {
    vi.mocked(api.fetchProviders).mockRejectedValue(new Error("Cannot reach the backend."));
    render(<ProviderTable endpoints={{ groq: ENDPOINTS.groq }} />);
    expect(await screen.findByRole("row", { name: /groq .*\/x Unavailable Unavailable/ })).toBeTruthy();
  });
});
