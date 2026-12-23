import { useApiResource } from "../../shared/api";
import { formatCount, plural } from "../../shared/lib/format";
import { fetchProviderModels } from "./api";
import { BACKENDS } from "./blueprintModel";

/** What the line under the model field says about the provider's list. */
function hintFor(provider, models, error) {
  if (!provider) return undefined;
  if (error) return error.message;
  if (!models) return `Loading the models ${provider} offers.`;
  const count = `${formatCount(models.length)} ${plural(models.length, "model", "models")}`;
  return `Type a name, or pick from the ${count} ${provider} offers.`;
}

/** The models `provider` offers now, and a hint for the field that chooses one. */
export function useProviderModels(provider) {
  const known = BACKENDS.includes(provider) ? provider : null;
  const { data, error } = useApiResource(known, (signal) => fetchProviderModels(known, signal));
  // The last list stays in `data` while another provider's loads.
  const models = known && data?.provider === known ? data.models : undefined;
  return { models: models ?? [], hint: hintFor(known, models, error) };
}
