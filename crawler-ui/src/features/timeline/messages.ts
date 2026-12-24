/** The words of the timeline. Counts arrive formatted. */
export const timelineMessages = {
  title: "Timeline",
  live: "Live",
  end: "End",
  returnToLive: "Return to live",
  toStart: "Go to the first event",
  toEnd: "Go to the end",
  previous: "Previous event",
  next: "Next event",
  play: "Play replay",
  pause: "Pause replay",
  speed: "Playback speed",
  speedIs: (speed: string) => `Playback speed ${speed} times, press to change`,
  noEvents: "No events yet",
  showEvents: "Show events",
  hideEvents: "Hide events",
  eventOf: (event: string, total: string) => `Event ${event} of ${total}`,
  pages: (count: string, one: boolean) => `${count} ${one ? "page" : "pages"}`,
  spoken: (event: string, pages: string, clock: string) =>
    `${event}, ${pages} found${clock === "" ? "" : `, at ${clock}`}`,
} as const;
