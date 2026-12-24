import { expect, it } from "vitest";

import { pageName } from "./pageName";

it("names a page by the last part of its address, in letters", () => {
  expect(pageName("https://fr.wikipedia.org/wiki/Universit%C3%A9_de_Tunis")).toBe("Université de Tunis");
  expect(pageName("https://react.dev/learn/")).toBe("learn");
  expect(pageName("https://react.dev/")).toBe("react.dev");
  expect(pageName("https://x.org/100%")).toBe("100%");
});
