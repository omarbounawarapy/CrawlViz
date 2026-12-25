import { useApiResource } from "../../shared/api";
import { formatCount, plural } from "../../shared/lib/format";
import { fetchProviderModels } from "./api";
import { BACKENDS, LOCAL_PROVIDER } from "./blueprintModel";

/** What the line under the model field says about the provider's list. */
function hintFor(provider, models, error) {
  if (!provider) return undefined;
  const name = provider === LOCAL_PROVIDER ? "your local server" : provider;
  if (error && provider === LOCAL_PROVIDER) return "No local server answers yet. Test the model to see what to do.";
  if (error) return error.message;
  if (!models) return `Loading the models ${name} offers.`;
  if (!models.length && provider === LOCAL_PROVIDER) return "Your local server has no model yet.";
  const count = `${formatCount(models.length)} ${plural(models.length, "model", "models")}`;
  return `Type a name, or pick from the ${count} ${name} offers.`;
}

/** The models `provider` offers now, and a hint for the field that chooses one. */
export function useProviderModels(provider) {
  const known = BACKENDS.includes(provider) ? provider : null;
  const { data, error, refetch } = useApiResource(known, (signal) => fetchProviderModels(known, signal));
  // The last list stays in `data` while another provider's loads.
  const models = known && data?.provider === known ? data.models : undefined;
  return { models: models ?? [], hint: hintFor(known, models, error), refetch };
}
