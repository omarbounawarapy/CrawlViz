/** The words of the export row on the data page. */
export const exportMessages = {
  csv: "Export CSV",
  jsonl: "Export JSONL",
  exporting: "Preparing the file…",
  wholeDataset: "Every record of the dataset, with its page address, run, score and saved time.",
  oneRun: "Every record of the chosen run, with its page address, score and saved time.",
  failed: (reason: string) => `The file could not be made. ${reason}`,
} as const;
