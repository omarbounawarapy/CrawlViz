/** Small ports behind the NLP illustrations; tested against fixtures the Python code wrote. */

/** Mean of the `k` highest similarities, as FeatureExtractor.target_similarity. */
export function topKMean(similarities: number[], k: number): number {
  const top = [...similarities].sort((a, b) => b - a).slice(0, Math.max(1, k));
  return top.reduce((a, b) => a + b, 0) / top.length;
}

const SENTENCE_END = /(?<!\b\w)[.!?\u2026]["'\u00bb\u201d)\]]*\s+(?![a-z\u00df-\u00ff])/g;

/** Link context as src/crawlviz/extract/link_context.py builds it: the link's sentence, cut around the link. */
export function linkContext(text: string, anchor: string, limit: number): string {
  const at = text.indexOf(anchor);
  const marks = [...text.matchAll(SENTENCE_END)].map((m) => ({ closes: m.index, next: m.index + m[0].length }));
  const first = marks.filter((m) => m.next <= at).at(-1)?.next ?? 0;
  const last = marks.find((m) => m.closes >= at + anchor.length)?.next ?? text.length;
  const sentence = text.slice(first, last);
  if (sentence.trim().length <= limit) return sentence.trim();
  return cutAround(sentence, at - first, at - first + anchor.length, limit);
}

function cutAround(sentence: string, start: number, end: number, limit: number): string {
  const room = limit - (end - start);
  if (room <= 0) return sentence.slice(start, end).slice(0, limit).trim();
  let left = Math.max(0, Math.min(start - Math.floor(room / 2), sentence.length - limit));
  let right = Math.min(sentence.length, left + limit);
  if (left > 0 && sentence[left - 1] !== " ") {
    const space = sentence.slice(left, start).indexOf(" ");
    left = space < 0 ? start : left + space + 1;
  }
  if (right < sentence.length && sentence[right] !== " ") {
    const space = sentence.slice(end, right).lastIndexOf(" ");
    right = space < 0 ? end : end + space;
  }
  return sentence.slice(left, right).trim();
}

/** The cosine distance between two directions given in degrees. */
const angleDistance = (a: number, b: number) => 1 - Math.cos(((a - b) * Math.PI) / 180);

const NOISE = -1;

/** DBSCAN with cosine distance over points given as angles in degrees; -1 is noise (sklearn labels). */
export function clusterAngles(angles: number[], eps: number, minSamples: number): number[] {
  const near = angles.map((a) => angles.flatMap((b, index) => (angleDistance(a, b) <= eps ? [index] : [])));
  const labels = angles.map(() => NOISE);
  const isCore = (index: number) => (near[index]?.length ?? 0) >= minSamples;
  let cluster = 0;
  for (const start of angles.keys()) {
    if (labels[start] !== NOISE || !isCore(start)) continue;
    const queue = [start];
    for (const index of queue) {
      if (labels[index] !== NOISE) continue;
      labels[index] = cluster;
      if (isCore(index)) queue.push(...(near[index] ?? []));
    }
    cluster += 1;
  }
  return labels;
}
