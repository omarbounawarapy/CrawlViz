/** The steps of the blueprint form, in order, and which step holds which field. */
export const STEPS = [
  ["about", "About"],
  ["sources", "Sources"],
  ["relevance", "Relevance"],
  ["extraction", "Extraction"],
  ["limits", "Limits"],
  ["review", "Review"],
];

// Which step holds the field an error id names.
export function stepOf(id = "") {
  if (/^bp-(blueprint_id|id|target_topic)$/.test(id)) return "about";
  if (/^bp-(seed|domain)/.test(id)) return "sources";
  if (/^bp-(strategy|scoring|expansion|num-descriptions|llm)/.test(id)) return "relevance";
  if (/^bp-(field|extraction)/.test(id)) return "extraction";
  if (/^bp-(max_|no_progress)/.test(id)) return "limits";
  return null;
}
