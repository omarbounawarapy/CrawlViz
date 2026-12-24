import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { StartWarnings } from "./StartWarnings";

afterEach(cleanup);

const NO_LIMITS = { limits: [], problems: [], llm_call_limit: null, llm_token_limit: null, llm_cost_limit_usd: null };
const said = (limits: object) =>
  render(<StartWarnings check={{ ...NO_LIMITS, ...limits }} expectedCalls={500} />).container.textContent;

it("warns that nothing limits the LLM, unless calls, tokens or cost do", () => {
  expect(said({})).toMatch(/about 500 LLM calls, and no limit is set/);
  expect(said({ llm_token_limit: 9000 })).toBe("");
  expect(said({ llm_cost_limit_usd: 0.5 })).toBe("");
  expect(said({ llm_call_limit: 100 })).toMatch(/a crawl may make 100/);
});
