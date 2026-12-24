export const errorMessages = {
  crashed: {
    title: "Something went wrong",
    lead: "The interface hit an error and stopped drawing. A crawl running in the backend is not affected.",
    reload: "Reload",
    toGraph: "Back to the graph",
  },
  notFound: {
    title: "This page does not exist",
    lead: (route: string) =>
      `Nothing lives at #/${route}. The address may be mistyped or from an older version of the app.`,
    toGraph: "Go to the graph",
    toRun: "Start a run",
  },
} as const;
