import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import ProviderTable from "./ProviderTable";
import { fetchProviders } from "./api";

vi.mock("./api", () => ({
  fetchProviders: vi.fn(() =>
    Promise.resolve({
      groq: { models: ["openai/gpt-oss-120b"], keys: 2 },
      openai: { models: [], keys: 0 },
    }),
  ),
}));

describe("ProviderTable", () => {
  it("shows each provider's URL, models and stored keys", async () => {
    render(<ProviderTable endpoints={{ groq: "https://api.groq.com/x", openai: "https://api.openai.com/y" }} />);
    await waitFor(() => expect(screen.getByText("2 stored")).toBeTruthy());
    expect(fetchProviders).toHaveBeenCalled();
    expect(screen.getByText("https://api.groq.com/x")).toBeTruthy();
    expect(screen.getByText("openai/gpt-oss-120b")).toBeTruthy();
    expect(screen.getByText("No key stored")).toBeTruthy();
  });
});
