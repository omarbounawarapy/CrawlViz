import type { BlueprintFile } from "../blueprints";

/** The parts of a blueprint the run page shows. A blueprint is a file people edit, so any part can be missing. */
export interface RunBlueprint {
  target_topic?: string;
  /** Keyed by domain name in a current blueprint, a list in an older one. */
  domains?: object;
  extraction?: BlueprintFile["extraction"];
  scoring?: { strategy?: string; params?: { scoring_type?: string; model_information?: string } };
  stop_conditions?: { max_nodes?: number | null; max_depth?: number | null; priority_strategy?: string };
}

/** The provider and model a blueprint scores pages with. */
export const llmOf = (blueprint: RunBlueprint) => ({
  provider: blueprint.scoring?.params?.scoring_type ?? null,
  model: blueprint.scoring?.params?.model_information ?? null,
});
