import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { LoggedEvent, StageStat } from "../crawl-session";
import { PipelinePanel } from ".";

const IDLE: StageStat = {
  started: 0,
  completed: 0,
  failed: 0,
  queue_size: 0,
  last_duration_ms: null,
  avg_duration_ms: null,
  _totalDuration: 0,
  _samples: 0,
};

const tick = (detail: string): LoggedEvent => ({
  type: "PIPELINE_EVENT",
  ts: 1,
  stage: "request",
  phase: "completed",
  node_id: null,
  worker_id: null,
  queue_size: 0,
  duration_ms: 12,
  detail,
  _receivedAt: 1,
});

const boxOf = (stage: string) => {
  const stages = within(screen.getByRole("region", { name: "Pipeline stages" }));
  return stages.getByRole("heading", { name: stage }).closest("li")?.textContent;
};

describe("PipelinePanel", () => {
  it("says in words what each stage is doing", () => {
    const pipelineStats = {
      request: { ...IDLE, started: 9, completed: 6, queue_size: 4, avg_duration_ms: 340, last_duration_ms: 90 },
      extraction: { ...IDLE, started: 5, completed: 5 },
      scoring: { ...IDLE, started: 3, completed: 1, failed: 2 },
    };
    render(<PipelinePanel pipelineStats={pipelineStats} eventLog={[]} errors={[]} />);
    expect(boxOf("Request")).toBe("RequestRunning63 in flight · queue 4avg 340ms · last 90ms");
    expect(boxOf("Extraction")).toMatch(/Done.*no timing yet/);
    expect(boxOf("Scoring")).toMatch(/Has failures.*2 failed/);
    expect(boxOf("Export")).toMatch(/Idle/);
  });

  it("lists the newest events first, forty at most", () => {
    const eventLog = Array.from({ length: 45 }, (_, index) => tick(`page ${String(index)}`));
    render(<PipelinePanel pipelineStats={{}} eventLog={eventLog} errors={[]} />);
    const shown = screen.getAllByText(/^page \d+$/).map((element) => element.textContent);
    expect(shown).toHaveLength(40);
    expect(shown[0]).toBe("page 44");
  });

  it("says so when there are no events and no errors", () => {
    render(<PipelinePanel pipelineStats={{}} eventLog={[]} errors={[]} />);
    expect(screen.getByText("No pipeline events yet.")).toBeTruthy();
    expect(screen.getByText("No errors recorded.")).toBeTruthy();
  });
});
