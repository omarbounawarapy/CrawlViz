/** The stages a page and a crawl go through, in order, with their labels. */
import type { NodeState, PipelineStage } from "../../../../../docs/crawl_messages";

export const NODE_STATE_ORDER: readonly NodeState[] = ["CREATED", "FETCHED", "FILTERED", "SCORED", "EXPANDED"];

export const PIPELINE_STAGES: readonly PipelineStage[] = [
  "request",
  "extraction",
  "filtering",
  "scoring",
  "priority",
  "transformation",
  "export",
];

export const PIPELINE_STAGE_LABELS: Readonly<Record<PipelineStage, string>> = {
  request: "Request",
  extraction: "Extraction",
  filtering: "Filtering",
  scoring: "Scoring",
  priority: "Priority",
  transformation: "Transform",
  export: "Export",
};
