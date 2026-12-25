import { expect, it } from "vitest";
import { render } from "@testing-library/react";
import { LlmCallsNote } from "./LlmCallsNote";

const words = (calls: Parameters<typeof LlmCallsNote>[0]["calls"]) =>
  render(<LlmCallsNote calls={calls} />).container.textContent;

it("says how many calls were made, of how many, and how many were refused", () => {
  expect(words({ used: 3, limit: null, refused: 0 })).toBe("LLM calls so far: 3. No cap is set.");
  expect(words({ used: 10, limit: 10, refused: 0 })).toBe("LLM calls: 10 of 10.");
  expect(words({ used: 10, limit: 10, refused: 1 })).toContain(" 1 call was refused");
  expect(words({ used: 10, limit: 10, refused: 4 })).toContain(" 4 calls were refused");
});
