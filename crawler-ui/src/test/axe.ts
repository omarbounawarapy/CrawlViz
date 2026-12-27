import axe, { type RuleObject } from "axe-core";

interface AxeOptions {
  /** The node is a whole page, so everything must be in a landmark. */
  page?: boolean;
  rules?: RuleObject;
}

/**
 * Runs axe-core on a rendered node and returns its violations as readable lines, so a failing
 * test names the rule and the elements. jsdom does no layout, so colour contrast is left to the
 * contrast check in the audit notes; `region` is off for parts rendered outside a full page.
 */
export async function axeViolations(node: Element, { page = false, rules = {} }: AxeOptions = {}): Promise<string[]> {
  const result = await axe.run(node, {
    resultTypes: ["violations"],
    rules: { "color-contrast": { enabled: false }, region: { enabled: page }, ...rules },
  });
  return result.violations.map(
    ({ id, help, nodes }) => `${id}: ${help}\n    ${nodes.map(({ target }) => target.join(" ")).join("\n    ")}`,
  );
}

/** Every <label for> must point at an element a label can name. */
export function orphanLabels(root: Element): string[] {
  const labelable = new Set(["INPUT", "SELECT", "TEXTAREA", "BUTTON", "METER", "OUTPUT", "PROGRESS"]);
  return [...root.querySelectorAll<HTMLLabelElement>("label[for]")]
    .filter(({ htmlFor }) => !labelable.has(root.ownerDocument.getElementById(htmlFor)?.tagName ?? ""))
    .map(({ htmlFor, textContent }) => `label for="${htmlFor}" (${textContent.trim()})`);
}
