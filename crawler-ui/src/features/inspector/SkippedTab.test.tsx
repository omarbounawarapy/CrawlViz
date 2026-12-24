import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { request } from "../../shared/api";
import { axeViolations } from "../../test/axe";
import type { SkippedLink, SkippedLinks } from "./skippedLinks";
import { SkippedTab } from "./SkippedTab";

vi.mock("../../shared/api", async (original) => ({ ...(await original<object>()), request: vi.fn() }));

const PAGE = { node_id: "0", url: "https://x.org/" };
const link = (path: string, more: Partial<SkippedLink> = {}): SkippedLink => ({
  url: PAGE.url + path,
  reason: "not_sampled",
  nlp_score: 0.12,
  llm_score: null,
  error: null,
  ...more,
});
const show = (reply: Partial<SkippedLinks>) => {
  vi.mocked(request).mockResolvedValue({ ...PAGE, links: [], already_found: 0, undecided: 0, ...reply });
  return render(<SkippedTab page={PAGE} source={{ kind: "recorded", runId: "wiki 1" }} revision="" />);
};

describe("SkippedTab", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("lists the skipped links by reason, with the score that decided it", async () => {
    const { container } = show({
      links: [
        link("late", { reason: "budget_exhausted", nlp_score: 0.6, llm_score: 71 }),
        link("low"),
        link("gone", { reason: "fetch_failed", error: "HTTP 404" }),
      ],
      already_found: 4,
    });
    const headings = await screen.findAllByRole("heading", { level: 3 });
    expect(headings.map((heading) => heading.textContent)).toEqual([
      "Judged off-topic (1)",
      "Could not be fetched (1)",
      "Page limit reached (1)",
    ]);
    const [low, gone, late] = screen.getAllByRole("listitem");
    expect(low?.textContent).toBe("https://x.org/lowNLP 12");
    expect(gone?.textContent).toMatch(/HTTP 404$/);
    expect(late?.textContent).toBe("https://x.org/lateNLP 60LLM 71");
    expect(screen.getByText(/4 links left out before scoring/)).toBeTruthy();
    expect(vi.mocked(request).mock.calls[0]?.[1]).toBe("/api/v2/runs/wiki%201/nodes/0/skipped-links");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows a long list in steps", async () => {
    show({ links: Array.from({ length: 30 }, (_, index) => link(`p${String(index)}`)) });
    fireEvent.click(await screen.findByRole("button", { name: "Show 5 more" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(30);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("tells a page without skipped links from one that is not finished", async () => {
    show({ undecided: 2 }).unmount();
    show({ undecided: 2 });
    expect(await screen.findByText(/has been skipped so far/)).toBeTruthy();
    expect(screen.getByText(/2 links still waiting/)).toBeTruthy();
  });
});
