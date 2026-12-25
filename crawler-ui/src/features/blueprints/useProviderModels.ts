import { useApiResource } from "../../shared/api";
import { formatCount, plural } from "../../shared/lib";
import { fetchProviderModels, type OfferedModel } from "./api";
import { BACKENDS, LOCAL_PROVIDER } from "./blueprintFormat";
import { modelMessages as copy } from "./messages";

/** What the line under the model field says about the provider's list. */
function hintFor(provider: string, models: OfferedModel[] | undefined, error: Error | null): string {
  const isLocal = provider === LOCAL_PROVIDER;
  if (error) return isLocal ? copy.noLocalServer : error.message;
  const name = isLocal ? copy.localServer : provider;
  if (!models) return copy.loading(name);
  if (models.length === 0 && isLocal) return copy.noLocalModel;
  return copy.offered(`${formatCount(models.length)} ${plural(models.length, "model", "models")}`, name);
}

export interface ProviderModelsChoice {
  models: OfferedModel[];
  /** For the field that chooses a model; absent while no known provider is chosen. */
  hint: string | undefined;
  refetch: () => void;
}

/** The models `provider` offers now, and a hint for the field that chooses one. */
export function useProviderModels(provider: string): ProviderModelsChoice {
  const isKnown = BACKENDS.includes(provider);
  const { data, error, refetch } = useApiResource(isKnown ? provider : null, (signal) =>
    fetchProviderModels(provider, signal),
  );
  // The last list stays in `data` while another provider's loads.
  const models = isKnown && data?.provider === provider ? data.models : undefined;
  return { models: models ?? [], hint: isKnown ? hintFor(provider, models, error) : undefined, refetch };
}
