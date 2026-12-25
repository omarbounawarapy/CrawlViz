import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import KeysPanel from "./KeysPanel";

vi.mock("../api");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.fetchKeys).mockResolvedValue({ groq: [{ id: "abc", last4: "1234", last_used: null }] });
  vi.mocked(api.fetchProviders).mockResolvedValue({
    groq: { models: ["m1"], keys: 1, needs_key: true },
    local: { models: [], keys: 0, needs_key: false },
  });
});

const paste = async (secret: string) => {
  await screen.findByText(/Key ending/);
  const box = screen.getByLabelText<HTMLInputElement>("API key");
  fireEvent.change(box, { target: { value: secret } });
  fireEvent.click(screen.getByRole("button", { name: "Add key" }));
  return box;
};

describe("API keys", () => {
  it("lists each provider with its keys, which show their last characters only", async () => {
    render(<KeysPanel />);
    expect((await screen.findByText(/Key ending/)).closest("code")?.textContent).toBe("••••Key ending 1234");
    expect(screen.getByRole("heading", { name: "groq 1 key · used with m1" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "local no key needed" })).toBeTruthy();
  });

  it("adds a key and forgets it", async () => {
    vi.mocked(api.addKey).mockResolvedValue({ id: "new" });
    render(<KeysPanel />);
    const box = await paste(" sk-new-key ");
    expect(await screen.findByText(/^Key added to groq/)).toBeTruthy();
    expect(api.addKey).toHaveBeenCalledWith("groq", "sk-new-key");
    await waitFor(() => {
      expect(box.value).toBe("");
    });
  });

  it("keeps a key that could not be stored, and says why", async () => {
    vi.mocked(api.addKey).mockRejectedValue(new Error("That key is stored already."));
    render(<KeysPanel />);
    const box = await paste("sk-old-key");
    expect(await screen.findByText("That key is stored already.")).toBeTruthy();
    expect(box.value).toBe("sk-old-key");
  });

  it("removes a key on the second press", async () => {
    vi.mocked(api.removeKey).mockResolvedValue({ removed: "abc" });
    render(<KeysPanel />);
    const remove = await screen.findByRole("button", { name: "Remove key ending 1234 from groq" });
    fireEvent.click(remove);
    expect(api.removeKey).not.toHaveBeenCalled();
    fireEvent.click(remove);
    expect(await screen.findByText("Key removed from groq.")).toBeTruthy();
    expect(api.removeKey).toHaveBeenCalledWith("groq", "abc");
  });
});
