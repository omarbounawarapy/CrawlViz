/** What the crawl state is built from: the crawl's messages and the notes this app adds to them. */
import type { CrawlMessage } from "../../../../../docs/crawl_messages";
import type { StatusBoard } from "./subsystems";

/** What the app itself notices, which the crawl does not say. */
export type AppNote =
  | { type: "__WS_CONNECTED" }
  | { type: "__WS_DISCONNECTED" }
  /** The user's stop request was accepted: CRAWL_STOPPED does not say who asked. */
  | { type: "__USER_STOPPED" }
  /** The feed closed without CRAWL_STOPPED and the backend says no crawl is running. */
  | { type: "__CRAWL_ENDED"; crawl_state: string | null }
  /** The backend's whole board, asked for when the feed opened. */
  | { type: "__STATUS_BOARD"; board: StatusBoard };

/** `_receivedAt` is in milliseconds; an event without it is stamped when it is logged. */
export type CrawlEvent = (CrawlMessage | AppNote) & { _receivedAt?: number };

/** An event as the log keeps it, with when it came. */
export type LoggedEvent = CrawlEvent & { _receivedAt: number };

export type CrawlAction =
  | CrawlEvent
  | { type: "__RESET" }
  | { type: "__BATCH"; events: readonly CrawlEvent[] }
  | { type: "__REPLAY_SEEK"; index: number }
  | { type: "__REPLAY_EXIT" };

/** Takes the events of a crawl; the replay controls need a CrawlDispatch. */
export type EventDispatch = (event: CrawlEvent) => void;

export type CrawlDispatch = (action: CrawlAction) => void;
