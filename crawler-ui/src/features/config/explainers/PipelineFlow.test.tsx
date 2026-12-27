import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { crawlSettings } from "../crawlSettings";
import defaults from "../fixtures/defaults.json";
import PipelineFlow from "./PipelineFlow";

const { pipelines } = crawlSettings(defaults);

const PIPELINES = {
  ...pipelines,
  fetch: { workers: 4, max_queue_size: null },
  extract: { workers: 1, max_queue_size: 50 },
};

const spokenPicture = () => screen.getByRole("img").getAttribute("aria-label");

describe("pipeline picture", () => {
  it("draws every stage with its workers and queue bound", () => {
    render(<PipelineFlow pipelines={PIPELINES} batchSize={100} />);
    expect(spokenPicture()).toContain("10 stages: 5 on the fetch path, 3 scoring");
    expect(spokenPicture()).toContain("Extract: 1 worker, queue up to 50.");
    expect(spokenPicture()).toContain("Fetch: 4 workers, queue unbounded.");
    expect(spokenPicture()).toContain("Export: batch of 100 rows.");
  });

  it("says row, not rows, for a batch of one", () => {
    render(<PipelineFlow pipelines={PIPELINES} batchSize={1} />);
    expect(spokenPicture()).toContain("batch of 1 row.");
  });

  it("shows the items waiting in each queue while a crawl runs, and only then", () => {
    const { rerender } = render(<PipelineFlow pipelines={PIPELINES} batchSize={10} queues={{ fetch: { size: 4 } }} />);
    expect(screen.getByText("4 waiting now")).toBeTruthy();
    rerender(<PipelineFlow pipelines={PIPELINES} batchSize={10} queues={null} />);
    expect(screen.queryByText(/waiting now/)).toBeNull();
  });
});
