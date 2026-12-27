/** What each colour of the graph stands for, as CSS variables, so a change of theme needs no redraw. */
import { colorVar } from "../../shared/theme";
import { type NODE_STATE_ORDER } from "../crawl-session";

type Stage = (typeof NODE_STATE_ORDER)[number];

/** How promising the crawler judged a page. Nothing else on the page is vermilion. */
export const RELEVANCE = colorVar.vermilion;

/** One ink ramp for how far a page has come: darker is further along. */
export const STAGE_FILL: Record<Stage, string> = {
  CREATED: colorVar.stageCreated,
  FETCHED: colorVar.stageFetched,
  FILTERED: colorVar.stageFiltered,
  SCORED: colorVar.stageScored,
  EXPANDED: colorVar.stageExpanded,
};

export const STAGE_STROKE: Record<Stage, string> = {
  CREATED: colorVar.stageCreatedStroke,
  FETCHED: colorVar.stageFetchedStroke,
  FILTERED: colorVar.stageFilteredStroke,
  SCORED: colorVar.stageScoredStroke,
  EXPANDED: colorVar.stageExpandedStroke,
};

/** Links that never became pages: skipped ones are hollow, those followed without the LLM are filled. */
export const LINK_MARK = {
  dropped: { fill: colorVar.paper, stroke: colorVar.muted },
  trusted: { fill: colorVar.ink2, stroke: colorVar.ink2 },
} as const;
