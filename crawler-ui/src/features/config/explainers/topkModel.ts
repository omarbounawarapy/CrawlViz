// Small ports behind the NLP illustrations; tested against fixtures the Python code wrote.

/** Mean of the `k` highest similarities, as FeatureExtractor.target_similarity. */
export function topKMean(similarities, k) {
  const top = [...similarities].sort((a, b) => b - a).slice(0, Math.max(1, k));
  return top.reduce((a, b) => a + b, 0) / top.length;
}

const SENTENCE_END = /(?<!\b\w)[.!?\u2026]["'\u00bb\u201d)\]]*\s+(?![a-z\u00df-\u00ff])/g;

/** Link context as src/crawlviz/extract/link_context.py builds it: the link's sentence, cut around the link. */
export function linkContext(text, anchor, limit) {
  const at = text.indexOf(anchor);
  const marks = [...text.matchAll(SENTENCE_END)].map((m) => ({ closes: m.index, next: m.index + m[0].length }));
  const first = marks.filter((m) => m.next <= at).at(-1)?.next ?? 0;
  const last = marks.find((m) => m.closes >= at + anchor.length)?.next ?? text.length;
  const sentence = text.slice(first, last);
  if (sentence.trim().length <= limit) return sentence.trim();
  return cutAround(sentence, at - first, at - first + anchor.length, limit);
}

function cutAround(sentence, start, end, limit) {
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

const unit = (deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
const cosDist = (a, b) => 1 - (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b));

/** DBSCAN with cosine distance over points given as angles in degrees; -1 is noise (sklearn labels). */
export function clusterAngles(angles, eps, minSamples) {
  const pts = angles.map(unit);
  const near = pts.map((p) => pts.flatMap((q, j) => (cosDist(p, q) <= eps ? [j] : [])));
  const labels = Array(pts.length).fill(-2);
  let next = 0;
  pts.forEach((_, i) => {
    if (labels[i] !== -2 || near[i].length < minSamples) return;
    labels[i] = next;
    const queue = [...near[i]];
    while (queue.length) {
      const j = queue.pop();
      if (labels[j] === -1 || labels[j] === -2) {
        labels[j] = next;
        if (near[j].length >= minSamples) queue.push(...near[j]);
      }
    }
    next += 1;
  });
  return labels.map((l) => (l === -2 ? -1 : l));
}
