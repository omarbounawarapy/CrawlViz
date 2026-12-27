import { formatCost, formatTokens } from "../../shared/lib";
import { TextInput, type TextInputProps } from "../../shared/ui";
import type { OfferedModel } from "./api";
import { relevanceMessages as copy } from "./messages";

/** What tells one model from another in the list: its size and price, where known. */
function detailsOf(model: OfferedModel): string {
  const { context_tokens: size, usd_per_million_input: input, usd_per_million_output: output } = model;
  const details = [
    size ? formatTokens(size) : "",
    input !== null && output !== null ? copy.price(formatCost(input), formatCost(output)) : "",
  ];
  return details.filter(Boolean).join("; ") || (model.name ?? model.id);
}

export interface ModelInputProps extends TextInputProps {
  /** The name of the list of models on the page. */
  listId: string;
  models: OfferedModel[];
}

/** A model name, typed or picked from the `models` its provider offers. */
export function ModelInput({ models, listId, ...input }: ModelInputProps) {
  return (
    <>
      <TextInput {...input} list={listId} placeholder={copy.modelExample} />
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
