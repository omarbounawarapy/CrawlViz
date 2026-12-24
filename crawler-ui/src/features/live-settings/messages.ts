/** The words of the panel that changes a running crawl. */
export const liveSettingsMessages = {
  title: "Change this crawl",
  lead: "These settings can change while the crawl runs. The timeline shows when you changed them.",
  close: "Close",
  loading: "Loading the settings of this crawl…",
  loadFailed: (reason: string) => `The settings could not be loaded. ${reason}`,
  retry: "Try again",
  notRunning: "No crawl is running, so there is nothing to change.",
  thisRun: "This run only",
  allRuns: "This run and future runs",
  applied: "Applied to this run. The saved settings are unchanged.",
  persisted: "Applied to this run and saved for future runs.",
  changedWords: {
    label: "not applied",
    hint: (current: string) => `Not applied yet. The crawl still uses ${current}.`,
  },
  failed: (reason: string) => `Not applied. ${reason}`,
};
