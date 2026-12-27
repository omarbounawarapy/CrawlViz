import { UnreachableError, useApiResource } from "../../shared/api";
import { checkCrawlStart, type CrawlToCheck, type StartCheck } from "./api";

const NO_LIMITS = Object.freeze({ limits: [], llm_call_limit: null, llm_token_limit: null, llm_cost_limit_usd: null });

/** What to know before the start of `crawl`; undefined until it is known, and for no crawl. */
export function useStartCheck(crawl: CrawlToCheck | null): { check: StartCheck | undefined; refused: boolean } {
  const { data, error } = useApiResource(crawl && JSON.stringify(crawl), (signal) => {
    if (!crawl) throw new Error("There is no crawl to check.");
    return checkCrawlStart(crawl, signal);
  });
  // A blueprint or settings that cannot be used refuse the check itself, for the reason they would refuse the start.
  const refusal = error && !(error instanceof UnreachableError) ? error.message : null;
  if (refusal !== null) return { check: { ...NO_LIMITS, problems: [refusal] }, refused: true };
  return { check: crawl ? data : undefined, refused: false };
}
