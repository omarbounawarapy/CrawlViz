/** The words of the "Why" and "Skipped" tabs. */
import { formatCount, formatPercent, formatScore, plural } from "../../shared/lib";
import type { CascadeSettings, ScoreExplanation } from "./scoreExplanation";
import type { SkipReason, SkippedLinks } from "./skippedLinks";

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
  not_recorded: "Not asked: the replayed run holds no answer to this prompt",
  cancelled: "Cancelled when the crawl ended",
};

export const recordMessages = {
  loading: "Reading the recording…",
  retry: "Try again",
  failed: (reason: string) => `The recording of this page could not be loaded. ${reason}`,
  sample: "This is the sample crawl. The details are recorded for the crawls you run yourself.",
  otherCrawl: "The backend no longer holds this crawl. Open it from the Runs page to see the details of its pages.",
} as const;

export const whyMessages = {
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

/** Each reason as a heading and what it means, in the order the tab lists them. */
export const SKIP_REASONS: Record<SkipReason, { title: string; meaning: string }> = {
  not_sampled: {
    title: "Judged off-topic",
    meaning: "The NLP score was under the lower cut-off, and the link was not drawn for the sample the LLM checks.",
  },
  below_cutoff: { title: "Judged off-topic", meaning: "The NLP score was under the lower cut-off." },
  depth_limit: { title: "Too deep", meaning: "The link is further from the seed page than this crawl may go." },
  duplicate: { title: "Already in the crawl", meaning: "Another page had led to the same address first." },
  robots_disallowed: {
    title: "Not allowed by the site",
    meaning: "The site's robots.txt does not allow the page, or could not be read.",
  },
  fetch_failed: { title: "Could not be fetched", meaning: "The page answered with an error." },
  retries_exhausted: {
    title: "Given up after several tries",
    meaning: "Every try to fetch the page, or to score the link, failed.",
  },
  budget_exhausted: {
    title: "Page limit reached",
    meaning: "The link was waiting its turn when the crawl had fetched all the pages it may.",
  },
  unfetched_at_stop: { title: "Crawl ended first", meaning: "The link was still waiting when the crawl ended." },
};

export const skippedMessages = {
  none: "No link of this page was skipped.",
  noneYet: "No link of this page has been skipped so far.",
  showMore: (count: number) => `Show ${formatCount(count)} more`,
  nlpScore: (score: number) => `NLP ${formatScore("nlp", score)}`,
  llmScore: (score: number) => `LLM ${formatScore("llm", score)}`,
  scale: "Scores run from 0 to 100.",
} as const;

/** What else became of the page's links, after the list of skipped ones. */
export function skippedNotes({ already_found, undecided }: SkippedLinks): string[] {
  const notes = [];
  if (undecided > 0) notes.push(`${links(undecided)} still waiting to be scored or fetched.`);
  if (already_found > 0) {
    const them = plural(already_found, "it", "them");
    notes.push(`${links(already_found)} left out before scoring, because the crawl had already found ${them}.`);
  }
  return notes;
}
