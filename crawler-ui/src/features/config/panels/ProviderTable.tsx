import { useApiResource } from "../../../shared/api";
import { ScrollRegion } from "../../common";
import { fetchProviders, type ProviderSummary } from "../api";
import { providerMessages as copy } from "./panelMessages";
import styles from "./ProviderTable.module.css";

/** What the table says about a provider's models and its keys. */
function describe(summary: ProviderSummary | undefined, hasFailed: boolean) {
  if (!summary) {
    const missing = hasFailed ? copy.unavailable : copy.loading;
    return { models: missing, keys: missing };
  }
  const withoutKey = summary.needs_key ? copy.noKey : copy.notNeeded;
  return {
    models: summary.models.join(", ") || copy.noModels,
    keys: summary.keys > 0 ? copy.stored(summary.keys) : withoutKey,
  };
}

export interface ProviderTableProps {
  /** The draft's request URL of each provider, so it shows unsaved edits. */
  endpoints: Record<string, string>;
}

/** One row per LLM provider: where its requests go, which models blueprints use with it, and its API keys. */
export default function ProviderTable({ endpoints }: ProviderTableProps) {
  const { data: providers, error } = useApiResource("providers", fetchProviders);
  return (
    <ScrollRegion label={copy.table}>
      <table className={styles.table}>
        <caption>{copy.caption}</caption>
        <thead>
          <tr>
            {[copy.provider, copy.url, copy.models, copy.keys].map((title) => (
              <th key={title} scope="col">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Object.entries(endpoints).map(([name, url]) => {
            const { models, keys } = describe(providers?.[name], error !== null);
            return (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td className={styles.url}>{url}</td>
                <td>{models}</td>
                <td>{keys}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
