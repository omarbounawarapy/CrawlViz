/** The synthetic crawl the app can show without a backend. The UI always says that it is one. */
import type { CandidateDecision, NodeState } from "../../../../docs/crawl_messages";

export interface SamplePage {
  slug: string;
  parent: string | null;
  /** The stage it ends at. */
  state: NodeState;
  /** 0 to 100; null for a page the LLM did not rate. */
  llm: number | null;
  /** 0 to 1 */
  nlp: number;
}

export interface SampleLink {
  parent: string;
  slug: string;
  decision: CandidateDecision;
  nlp: number;
}

export const SEED_SLUG = "Black_hole";
const MAX_PAGES = 3000;

const page = (slug: string, parent: string | null, state: NodeState, llm: number | null, nlp: number): SamplePage => ({
  slug,
  parent,
  state,
  llm,
  nlp,
});
const link = (parent: string, slug: string, decision: CandidateDecision, nlp: number): SampleLink => ({
  parent,
  slug,
  decision,
  nlp,
});

// A fixed tree that shows every encoding: pages stop at different stages, relevance spans the
// range, and the cascade skips or fast-tracks links.
export const SAMPLE_PAGES: readonly SamplePage[] = [
  page(SEED_SLUG, null, "EXPANDED", 92, 0.81),
  page("Event_horizon", "Black_hole", "EXPANDED", 88, 0.77),
  page("Hawking_radiation", "Black_hole", "EXPANDED", 85, 0.74),
  page("Schwarzschild_metric", "Event_horizon", "SCORED", 79, 0.69),
  page("Accretion_disk", "Black_hole", "EXPANDED", 74, 0.66),
  page("Singularity", "Event_horizon", "FILTERED", 71, 0.62),
  page("Information_paradox", "Hawking_radiation", "SCORED", 83, 0.72),
  page("Quasar", "Accretion_disk", "FILTERED", 58, 0.55),
  page("Neutron_star", "Black_hole", "SCORED", 63, 0.58),
  page("Gravitational_waves", "Black_hole", "EXPANDED", 81, 0.73),
  page("LIGO", "Gravitational_waves", "FETCHED", 54, 0.49),
  page("Virgo_interferometer", "Gravitational_waves", "CREATED", null, 0.47),
  page("Stellar_evolution", "Neutron_star", "FETCHED", 41, 0.44),
  page("White_dwarf", "Stellar_evolution", "CREATED", null, 0.39),
  page("Dark_matter", "Quasar", "CREATED", null, 0.36),
  page("Wormhole", "Singularity", "FILTERED", 46, 0.43),
  page("Science_fiction", "Wormhole", "CREATED", null, 0.22),
  // Trusted by the cascade without an LLM call: they still become pages.
  page("Kip_Thorne", "Black_hole", "FETCHED", null, 0.84),
  page("Stephen_Hawking", "Hawking_radiation", "CREATED", null, 0.88),
  page("Rainer_Weiss", "Gravitational_waves", "FETCHED", null, 0.82),
  page("Pulsar", "Neutron_star", "CREATED", null, 0.79),
];

/** Links decided on without an LLM call: the trusted ones are among the pages above. */
export const SAMPLE_LINKS: readonly SampleLink[] = [
  link("Black_hole", "Interstellar_(film)", "dropped", 0.12),
  link("Black_hole", "List_of_video_games", "dropped", 0.06),
  link("Black_hole", "Kip_Thorne", "trusted_no_llm", 0.84),
  link("Event_horizon", "Event_Horizon_(film)", "dropped", 0.09),
  link("Hawking_radiation", "Stephen_Hawking", "trusted_no_llm", 0.88),
  link("Hawking_radiation", "Steven_Seagal", "dropped", 0.03),
  link("Gravitational_waves", "Nobel_Prize", "dropped", 0.18),
  link("Gravitational_waves", "Rainer_Weiss", "trusted_no_llm", 0.82),
  link("Accretion_disk", "Saturn", "dropped", 0.15),
  link("Neutron_star", "Pulsar", "trusted_no_llm", 0.79),
  link("Wormhole", "Star_Trek", "dropped", 0.05),
];

/** How many pages `?demo=N` in the address asks for; 0 for the fixed sample. */
export function wantedPages(search: string): number {
  const wanted = Number.parseInt(new URLSearchParams(search).get("demo") ?? "", 10);
  return wanted > SAMPLE_PAGES.length ? Math.min(wanted, MAX_PAGES) : 0;
}

/** The same numbers from 0 to 1 every time, so a grown sample can be compared with the last one. */
function repeatableRandom(): () => number {
  let seed = 12_489_193;
  return () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 2 ** 32;
  };
}

interface GrownPage extends SamplePage {
  depth: number;
  /** How likely the next page hangs under this one. */
  weight: number;
}

function pickParent(pages: readonly GrownPage[], random: () => number): GrownPage | undefined {
  let left = random() * pages.reduce((total, { weight }) => total + weight, 0);
  return pages.find(({ weight }) => (left -= weight) <= 0) ?? pages[0];
}

const STAGES: readonly NodeState[] = ["CREATED", "FETCHED", "FILTERED", "SCORED", "EXPANDED"];

/** A leaf grows few pages of its own, a hub many, and deep pages almost none, so the tree stays bounded. */
function firstWeight(depth: number, parentWeight: number): number {
  if (depth >= 6) return 0.05;
  return 1 + (parentWeight > 1 ? 0.6 : 0) + (depth < 3 ? 0.8 : 0);
}

/**
 * A larger tree, to try the layout at the size of a real crawl. Branching is uneven on purpose: a
 * few hubs, many leaves, and scores that fall off with depth.
 */
export function grownSample(count: number): SamplePage[] {
  const random = repeatableRandom();
  const pages: GrownPage[] = [{ ...page(SEED_SLUG, null, "EXPANDED", 92, 0.81), depth: 0, weight: 1 }];
  while (pages.length < count) {
    const parent = pickParent(pages, random);
    if (!parent) break;
    const depth = parent.depth + 1;
    const score = Math.max(8, Math.round(92 - depth * 11 - random() * 18));
    const state = STAGES[Math.min(4, Math.floor(random() * (6 - depth)))] ?? "CREATED";
    const llm = random() < 0.75 ? score : null;
    const grown = page(`Topic_${String(pages.length)}`, parent.slug, state, llm, Math.max(0.05, score / 110));
    pages.push({ ...grown, depth, weight: firstWeight(depth, parent.weight) });
    parent.weight += 0.5;
  }
  return pages;
}
