import * as d3 from "d3";
import { describe, expect, it, vi } from "vitest";
import { drawGhosts } from "./drawGhosts";

describe("drawGhosts", () => {
  it("opens a skipped link on click, and not a followed one", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    d3.select(svg).append("g").attr("class", "ghosts");
    const onSkippedClick = vi.fn();
    const skipped = { parent_id: "1", url: "https://x.org/a", decision: "dropped", nlp_score: 0.1 };
    const trusted = { parent_id: "1", url: "https://x.org/b", decision: "trusted_no_llm", nlp_score: 0.9 };

    drawGhosts(d3.select(svg), [skipped, trusted], onSkippedClick);
    svg.querySelectorAll(".ghost-group").forEach((mark) => mark.dispatchEvent(new MouseEvent("click")));

    expect(onSkippedClick.mock.calls).toEqual([[skipped]]);
  });
});
