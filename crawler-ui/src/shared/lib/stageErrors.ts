/**
 * Plain words for a stage failure the crawl reports: what happened and what to do next.
 * The raw exception name stays out of the headline; the backend's (masked) message is kept
 * as the detail line.
 */

export interface StageFailure {
  stage: string;
  error_type?: string | null;
  error_message?: string | null;
}

export interface StageFailureText {
  /** What happened, in one short sentence. */
  summary: string;
  /** What the person can do about it. */
  advice: string;
}

// An aiohttp ClientResponseError message starts with the HTTP status: "429, message=...".
const HTTP_STATUS_AT_START = /^(\d{3})\b/;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_NOT_FOUND = 404;
const HTTP_FORBIDDEN = 403;
const HTTP_SERVER_ERROR_FROM = 500;

const RETRY_ADVICE = "The crawl retries it if retries are left; other pages carry on.";

const BY_TYPE: Record<string, StageFailureText> = {
  RobotsDisallowed: {
    summary: "The site's robots.txt does not allow this page.",
    advice: "The page is skipped on purpose; nothing to do.",
  },
  RobotsUnreadable: {
    summary: "The site's robots.txt could not be read, so its rules are unknown.",
    advice: "Its pages are skipped for now; check that the site is up, then crawl it again.",
  },
  TimeoutError: { summary: "The request took too long to answer.", advice: RETRY_ADVICE },
  ServerTimeoutError: { summary: "The site took too long to answer.", advice: RETRY_ADVICE },
  LlmTimeoutError: { summary: "The language model took too long to answer.", advice: RETRY_ADVICE },
  ClientConnectorError: {
    summary: "The site could not be reached.",
    advice: "Check the address and your connection; other pages carry on.",
  },
  ClientConnectionError: { summary: "The connection to the site broke.", advice: RETRY_ADVICE },
  ClientOSError: { summary: "The connection to the site broke.", advice: RETRY_ADVICE },
  ServerDisconnectedError: { summary: "The site closed the connection.", advice: RETRY_ADVICE },
  BlockedAddressError: {
    summary: "The page points at a private or local address, so it was not fetched.",
    advice: "This protects your network; nothing to do.",
  },
  TooManyRedirectsError: {
    summary: "The page redirected too many times.",
    advice: "The page is skipped; open it in a browser if you need it.",
  },
  ResponseTooLargeError: {
    summary: "The page was larger than the size limit.",
    advice: "Raise the response size limit on the config page if you need pages this large.",
  },
  UnsupportedContentTypeError: {
    summary: "The address is not a web page (for example a PDF or an image).",
    advice: "It is skipped; nothing to do.",
  },
  LlmMissingKeyError: {
    summary: "No API key is stored for the language model provider.",
    advice: "Add a key on the config page; scoring resumes for new pages.",
  },
  LlmOutputError: {
    summary: "The language model's answer could not be read.",
    advice: RETRY_ADVICE,
  },
};

function httpFailure(message: string): StageFailureText | null {
  const match = HTTP_STATUS_AT_START.exec(message);
  if (!match?.[1]) return null;
  const status = Number(match[1]);
  if (status === HTTP_TOO_MANY_REQUESTS) {
    return {
      summary: "The server asked the crawler to slow down (too many requests).",
      advice: "The crawler waits and retries; lower the fetch workers if this keeps happening.",
    };
  }
  if (status === HTTP_NOT_FOUND) {
    return { summary: "The page does not exist (not found).", advice: "It is skipped; nothing to do." };
  }
  if (status === HTTP_FORBIDDEN) {
    return { summary: "The server refused access to the page.", advice: "It is skipped; nothing to do." };
  }
  if (status >= HTTP_SERVER_ERROR_FROM) {
    return { summary: `The server had an error (HTTP ${String(status)}).`, advice: RETRY_ADVICE };
  }
  return {
    summary: `The server refused the request (HTTP ${String(status)}).`,
    advice: "It is skipped; nothing to do.",
  };
}

export function describeStageFailure(failure: StageFailure): StageFailureText {
  const type = failure.error_type ?? "";
  if (type === "ClientResponseError") {
    const http = httpFailure(failure.error_message ?? "");
    if (http) return http;
  }
  return (
    BY_TYPE[type] ?? {
      summary: `Something went wrong in the ${failure.stage} stage.`,
      advice: "Other pages carry on. The detail below says what failed.",
    }
  );
}
