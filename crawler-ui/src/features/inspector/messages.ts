/** The words of the "Why" tab. */
import { formatCount, formatPercent, formatScore, plural } from "../../shared/lib";
import type { CascadeSettings, ScoreExplanation } from "./scoreExplanation";

const PERCENT = 100;

/** The provider an offline crawl records: a script answers, no model. */
export const OFFLINE_PROVIDER = "offline";

const links = (count: number) => `${formatCount(count)} ${plural(count, "link", "links")}`;

const OUTCOMES: Record<string, string> = {
  ok: "Answered",
  repaired: "Answered after one correction",
  invalid_output: "The answer could not be read",
  bad_response: "The answer could not be read",
  http_error: "The provider refused the call",
  network_error: "The provider could not be reached",
  timeout: "No answer in time",
  no_key: "Not sent: no key is stored for the provider",
  cancelled: "Cancelled when the crawl ended",
};

export const whyMessages = {
  loading: "Reading the recording…",
  retry: "Try again",
  failed: (reason: string) => `The explanation could not be loaded. ${reason}`,
  sample: "This is the sample crawl. Prompts and replies are recorded for the crawls you run yourself.",
  otherCrawl: "The backend no longer holds this crawl. Open it from the Runs page to see how its pages were scored.",
  cutOffs: "Cut-offs of this crawl",
  noCutOffs: "This run did not record its cut-offs.",
  call: "What the LLM was asked",
  noCall: "This run did not keep the prompt and the reply.",
  offline: "This was an offline crawl: a script made up the score, no model judged the page.",
  sharedCall: "One call scores all the chosen links of a page, so the prompt lists other links too.",
  prompt: "Prompt",
  reply: "Reply",
  outcome: (outcome: string) => OUTCOMES[outcome] ?? outcome.replace(/_/g, " "),
} as const;

/** One sentence: what decided the score. The panel's heading already states the scores. */
export function verdict(explanation: ScoreExplanation): string {
  const nlp = `${formatScore("nlp", explanation.nlp_score)} of 100`;
  switch (explanation.step) {
    case "seed":
      return "The crawl started from this page, so it was not scored.";
    case "sent_to_llm":
      return "The LLM's rating decided this score.";
    case "trusted_without_llm":
      return (
        `Followed on its NLP score, ${nlp}, without asking the LLM: the score was high for its page, ` +
        "or the LLM calls allowed for the page or the crawl were used up."
      );
    case "llm_gave_no_score":
      return `The LLM was asked, but gave no score for this link. It was ranked on its NLP score, ${nlp}.`;
    case "not_recorded":
      return "This run did not record how the link to this page was scored.";
  }
}

/** How the crawl chose which links to drop, to trust and to ask the LLM about. */
export function cutOffs(cascade: CascadeSettings): string[] {
  const sampled = formatPercent(cascade.low_score_sample_fraction);
  const checked = formatPercent(cascade.high_score_llm_fraction);
  const rules = cascade.percentile_bucketing
    ? [
        `Lowest ${formatPercent(cascade.low_percentile / PERCENT)} of a page's links by NLP score: dropped, except ${sampled} kept as a sample. A page with fewer than ${links(cascade.percentile_min_links)} drops none.`,
        `Highest ${formatPercent(1 - cascade.high_percentile / PERCENT)}: trusted, except ${checked} that the LLM checks.`,
      ]
    : [
        `NLP score below ${formatScore("nlp", cascade.low_threshold)}: dropped, except ${sampled} kept as a sample.`,
        `NLP score above ${formatScore("nlp", cascade.high_threshold)}: trusted, except ${checked} that the LLM checks.`,
      ];
  rules.push("Everything between: the LLM decides.");
  if (cascade.max_llm_links_per_node !== null) {
    rules.push(`At most ${links(cascade.max_llm_links_per_node)} of one page go to the LLM.`);
  }
  return rules;
}
