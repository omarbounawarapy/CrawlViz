import { formatCost, formatTokens } from "../../shared/lib/format";
import { TextInput } from "../../shared/ui";

/** What tells one model from another in the list: its size and price, where known. */
function detailsOf(model) {
  const details = [];
  if (model.context_tokens) details.push(formatTokens(model.context_tokens));
  if (model.usd_per_million_input != null && model.usd_per_million_output != null) {
    const [input, output] = [model.usd_per_million_input, model.usd_per_million_output].map(formatCost);
    details.push(`per million tokens: ${input} in, ${output} out`);
  }
  return details.join("; ") || model.name || model.id;
}

/** A model name, typed or picked from the `models` its provider offers. */
export default function ModelInput({ models, ...input }) {
  const listId = `${input.id}-models`;
  return (
    <>
      <TextInput {...input} list={listId} placeholder="provider/model-name" />
      <datalist id={listId}>
        {models.map((model) => (
          <option key={model.id} value={model.id}>
            {detailsOf(model)}
          </option>
        ))}
      </datalist>
    </>
  );
}
