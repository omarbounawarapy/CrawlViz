import type { LoggedEvent } from "./crawlEvents";

/**
 * A message of the live feed, stamped with its time of arrival; null for anything that is not an
 * object with a type. A type this build does not know passes: the log shows it and the crawl state
 * ignores it.
 */
export function normalizeEvent(raw: string): LoggedEvent | null {
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof message !== "object" || message === null || !("type" in message)) return null;
  if (typeof message.type !== "string" || message.type === "") return null;
  return { ...(message as LoggedEvent), _receivedAt: Date.now() };
}
