import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NodeDetailRecord, PipelineEventMsg } from "../../../../docs/crawl_messages";
import type { CrawlPage, LoggedEvent } from "../crawl-session";
import { NodeInspector, type InspectorTab } from ".";
import { whyFollowed } from "./panelMessages";

const page = (node_id: string, parent_id: string | null, name: string): CrawlPage => ({
  node_id,
  parent_id,
  url: `https://site.test/${name}`,
  depth: parent_id === null ? 0 : 1,
  priority: 0.42,
  llm_score: 70,
  state: "SCORED",
  created_at: 0,
});

const SEED = page("s", null, "start");
const LINKED = page("p", "s", "linked");
const PAGES = new Map([SEED, LINKED].map((each) => [each.node_id, each]));
const DETAIL: NodeDetailRecord = {
  node_id: "p",
  nlp_score: 0.5,
  nlp_breakdown: { target_similarity: 0.4, boilerplate_score: -0.2 },
  llm_score: 70,
  priority: 0.42,
  priority_strategy: null,
};
const FAILED: LoggedEvent & PipelineEventMsg = {
  type: "PIPELINE_EVENT",
  ts: 1,
  stage: "request",
  phase: "failed",
  node_id: "p",
  worker_id: null,
  queue_size: 0,
  duration_ms: 1200,
  detail: "no answer",
  _receivedAt: 1,
};

function show(tab: InspectorTab, node = LINKED) {
  const onSelectNode = vi.fn();
  render(
    <NodeInspector
      node={node}
      detail={node === LINKED ? DETAIL : undefined}
      allNodes={PAGES}
      errors={[]}
      eventLog={[FAILED, { ...FAILED, node_id: "s", detail: "another page" }]}
      source={{ kind: "sample" }}
      running={false}
      tab={tab}
      onTabChange={vi.fn()}
      onSelectNode={onSelectNode}
      onClose={vi.fn()}
    />,
  );
  return onSelectNode;
}

describe("NodeInspector", () => {
  it("names the parent page by its address and selects it", () => {
    const onSelectNode = show("overview");
    fireEvent.click(screen.getByRole("button", { name: /^\/start, the parent page/ }));
    expect(onSelectNode).toHaveBeenCalledWith("s");
  });

  it("lists the pages found on a page", () => {
    const onSelectNode = show("overview", SEED);
    expect(screen.getByText("None (seed page)")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Children (1)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /\/linked/ }));
    expect(onSelectNode).toHaveBeenCalledWith("p");
  });

  it("shows each signal to 100, a negative one with its sign", () => {
    show("scoring");
    expect(screen.getByText("closeness to topic").closest("div")?.textContent).toMatch(/40$/);
    expect(screen.getByText("site furniture").closest("div")?.textContent).toMatch(/-20$/);
  });

  it("lists only the page's own pipeline events", () => {
    show("activity");
    expect(screen.getByText("failed: no answer").parentElement?.textContent).toMatch(/^Request.*1\.2s$/);
    expect(screen.queryByText(/another page/)).toBeNull();
  });
});

describe("whyFollowed", () => {
  it("says what decided it", () => {
    expect(whyFollowed(null, undefined)).toMatch(/^Seed page/);
    expect(whyFollowed("s", undefined)).toBe("No scoring was recorded for this page.");
    expect(whyFollowed("s", DETAIL)).toBe("The LLM rated this link 70 of 100, after NLP score 50 of 100.");
    expect(whyFollowed("s", { ...DETAIL, llm_score: null })).toBe(
      "Followed on NLP alone (NLP score 50 of 100); the LLM was not asked.",
    );
  });
});
