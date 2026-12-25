/** The words of the NLP section's examples. */
import { formatCount, formatDecimal, plural } from "../../../shared/lib";

const links = (count: number) => `${formatCount(count)} ${plural(count, "link", "links")}`;
const clusters = (count: number) => `${formatCount(count)} ${plural(count, "cluster", "clusters")}`;

export const nlpMessages = {
  topK: "How a link is compared with the target",
  topKSummary: (k: number, score: number) => {
    const basis = k === 1 ? "its single closest match" : `the average of its ${formatCount(k)} closest matches`;
    return `With k = ${formatCount(k)}, the link scores ${formatDecimal(score, 2)}, ${basis}.`;
  },
  topKLink: (link: string) =>
    `Link being scored: “${link}”. Each row is a reference text describing the target, with how close the link is to it.`,
  notCounted: " (not counted)",
  topKReading:
    "Solid bars count towards the average; striped ones do not. A larger k rewards links that match several reference texts at once.",
  cluster: "Which links form a cluster",
  clusterSummary: (groups: number, strays: number, degrees: number) =>
    `${clusters(groups)} and ${formatCount(strays)} stray ${plural(strays, "link", "links")}. Two links are neighbours when they sit within ${formatCount(degrees)}° of each other.`,
  clusterPicture: (total: number, strays: number, sizes: { letter: string; size: number }[]) =>
    [
      `${formatCount(total)} example links on a circle, grouped into ${clusters(sizes.length)} with ${formatCount(strays)} stray.`,
      ...sizes.map(({ letter, size }) => `Cluster ${letter}: ${links(size)}.`),
    ].join(" "),
  clusterReading: (minimum: number) =>
    `Filled dots are lettered by cluster; hollow dots belong to none. A cluster needs at least ${links(minimum)}, counting the link itself.`,
  context: "How much of the text around a link is kept",
  contextCut: (length: number, anchor: string, used: string) =>
    `${formatCount(length)} ${plural(length, "character is", "characters are")} too few for the link text “${anchor}”, so the scorer sees only “${used}”.`,
  contextKept: (used: string) => `The scorer sees: “${used}”`,
  contextLead: (anchor: string) => `A paragraph on the shop's page, with the link “${anchor}” inside it:`,
  contextReading: (length: number) =>
    `The highlighted part is kept. It is the sentence that holds the link; a sentence longer than ${formatCount(length)} characters is cut to the words nearest the link.`,
} as const;
