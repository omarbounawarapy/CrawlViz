import { expect, it } from "vitest";
import globalStyles from "./global.css?raw";

/** The style rules of the global sheet that apply to the root element. */
function rootRules(): CSSStyleRule[] {
  const sheet = document.createElement("style");
  sheet.textContent = globalStyles.replace(/@import[^;]+;/g, "");
  document.head.append(sheet);
  const rules = [...(sheet.sheet?.cssRules ?? [])];
  return rules
    .filter((rule) => rule instanceof CSSStyleRule)
    .filter((rule) => document.documentElement.matches(rule.selectorText));
}

it("leaves the root's font size to the reader's browser, since every rem follows it", () => {
  const rules = rootRules();
  expect(rules.length).toBeGreaterThan(0);
  expect(rules.filter((rule) => rule.style.fontSize !== "")).toEqual([]);
});
