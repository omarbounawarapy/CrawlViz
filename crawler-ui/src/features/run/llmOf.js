/** The provider and model a blueprint scores pages with. */
export const llmOf = (blueprint) => ({
  provider: blueprint?.scoring?.params?.scoring_type ?? null,
  model: blueprint?.scoring?.params?.model_information ?? null,
});
