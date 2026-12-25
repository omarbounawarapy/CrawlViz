/** What can be started from the Runs tab. Every run also repeats the four baselines, which are the same per seed. */
import { armName } from "./arms";
import { jobMessages as copy } from "./messages";
import type { JsonObject } from "./replies";

export interface JobArm {
  id: string;
  label: string;
  /** The flags that turn the arm on; none runs the baselines alone. */
  flags: JsonObject;
  /** The arm whose recorded runs tell what this one costs; null when it asks the LLM nothing new. */
  costsLike: string | null;
}

const BASELINES = ["bfs", "random", "anchor_lexical", "oracle"];

const CASCADE_JOB: JobArm = {
  id: "cascade",
  label: copy.live(armName("cascade")),
  flags: { cascade: true },
  costsLike: "cascade",
};

export const JOB_ARMS: readonly JobArm[] = [
  CASCADE_JOB,
  {
    id: "replay",
    label: copy.replayed(armName("cascade")),
    flags: { cascade: true, replay_only: true },
    costsLike: null,
  },
  {
    id: "llm_all",
    label: copy.live(armName("llm_all")),
    flags: { cascade: true, llm_all: true },
    costsLike: "llm_all",
  },
  {
    id: "no_llm",
    label: copy.replaysExpansion(armName("no_llm")),
    flags: { cascade: true, no_llm: true },
    costsLike: null,
  },
  { id: "baselines", label: copy.baselinesOnly(BASELINES.map(armName)), flags: {}, costsLike: null },
];

export const jobArm = (id: string): JobArm => JOB_ARMS.find((arm) => arm.id === id) ?? CASCADE_JOB;
