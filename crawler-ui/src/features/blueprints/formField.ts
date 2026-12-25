import { Field } from "../../shared/ui";

// Each field's DOM id, so validation errors can focus the field they name.
export const bpId = (...parts) => ["bp", ...parts].join("-");

/** A labelled form field that shows the validation error filed under its id. */
export const fieldWith = (errorFor) =>
  function field(label, id, node, extra) {
    return (
      <Field label={label} id={id} error={errorFor(id)} {...extra}>
        {(a) => node(a, !!errorFor(id))}
      </Field>
    );
  };
