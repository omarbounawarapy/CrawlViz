/**
 * The one HTTP client for the control API. Every call goes through `request`.
 *
 * - Every route but `/session` wants `Authorization: Bearer <token>`. A build that knows the
 *   token (`VITE_API_TOKEN`, matching `CRAWLVIZ_API_TOKEN`) uses it; otherwise the backend
 *   hands out the one it generated at start-up, fetched once and shared by concurrent first
 *   calls. A 401 means the backend restarted with a new token: ask again and retry once.
 * - `Content-Type: application/json` goes on every call, DELETE and bodyless POST included:
 *   the backend answers 415 without it.
 * - Each reply announces whether the backend could be reached (`API_STATUS_EVENT`), except a
 *   cancelled request, which says nothing about the backend.
 * - A request with no reply throws an `UnreachableError`.
 * - A reply that is not ok throws an `ApiError` with a message a person can act on, built from
 *   either error shape the backend sends: version 1 `{detail}` or version 2
 *   `{error: {code, message, params, field}}`.
 */

/** Empty in a build the backend serves itself: then every call goes to the page's own address. */
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

export const API_STATUS_EVENT = "crawlviz:api-status";

const SESSION_PATH = "/session";
const STATUS_UNAUTHORIZED = 401;
const STATUS_NOT_FOUND = 404;
const STATUS_SERVER_ERROR = 500;

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** One problem in a version 1 validation reply. */
export interface FieldProblem {
  path: string;
  message: string;
}

export type ErrorParam = string | number | boolean | null;

interface ApiErrorDetails {
  status: number;
  code?: string;
  field?: string | null;
  params?: Record<string, ErrorParam>;
  errors?: FieldProblem[];
}

/** A reply that was not ok. `code`, `field` and `params` come from version 2 routes. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly field: string | null | undefined;
  readonly params: Record<string, ErrorParam>;
  readonly errors: FieldProblem[] | undefined;

  constructor(message: string, details: ApiErrorDetails) {
    super(message);
    this.name = "ApiError";
    this.status = details.status;
    this.code = details.code;
    this.field = details.field;
    this.params = details.params ?? {};
    this.errors = details.errors;
  }
}

/** No reply at all: the backend is down, still starting, or on another address. */
export class UnreachableError extends Error {
  constructor() {
    super(`Cannot reach the backend at ${API_BASE_URL || window.location.origin}.`);
    this.name = "UnreachableError";
  }
}

export interface RequestOptions {
  body?: unknown;
  /** Cancels the request, for one a newer request replaces. */
  signal?: AbortSignal;
}

/** True for the error a request throws when its AbortSignal fired: a cancel, not a failure. */
export function isAbortError(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === "AbortError";
}

function announce(reachable: boolean): void {
  try {
    window.dispatchEvent(new CustomEvent(API_STATUS_EVENT, { detail: { reachable } }));
  } catch {
    /* no window */
  }
}

async function send(
  method: HttpMethod,
  path: string,
  headers: Record<string, string> | undefined,
  { body, signal }: RequestOptions,
): Promise<Response> {
  const init: RequestInit = { method };
  if (headers) init.headers = headers;
  if (body !== undefined) init.body = JSON.stringify(body);
  if (signal) init.signal = signal;
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, init);
  } catch (e) {
    if (isAbortError(e)) throw e;
    announce(false);
    throw new UnreachableError();
  }
  announce(true);
  return res;
}

// Error text a person can act on: what was asked, and what to check. A version 2 message is
// written for people; a version 1 detail can be bare, so it is told which call it answers.
function describe(res: Response, path: string, detail: string | null, forPeople: boolean): string {
  if (detail && forPeople) return detail;
  if (res.status === STATUS_NOT_FOUND && (!detail || detail === "Not Found")) {
    return `The backend has no endpoint ${path}. It may be running an older version; restart it from the repository root.`;
  }
  if (res.status >= STATUS_SERVER_ERROR) {
    const said = detail && detail !== res.statusText ? detail : "See its log for the traceback.";
    return `The backend failed handling ${path} (${String(res.status)}). ${said}`;
  }
  return detail ?? res.statusText;
}

interface ErrorBody {
  detail?: unknown;
  error?: { code?: string; message?: string; field?: string | null; params?: Record<string, ErrorParam> };
}

function problemsOf(detail: unknown): FieldProblem[] | undefined {
  const errors = (detail as { errors?: unknown } | null)?.errors;
  return Array.isArray(errors) ? (errors as FieldProblem[]) : undefined;
}

function detailText(body: ErrorBody, problems: FieldProblem[] | undefined): string | null {
  if (typeof body.error?.message === "string") return body.error.message;
  if (typeof body.detail === "string") return body.detail;
  if (problems) return problems.map((e) => `${e.path}: ${e.message}`).join("; ");
  return body.detail ? JSON.stringify(body.detail) : null;
}

async function failureOf(res: Response, path: string): Promise<ApiError> {
  const body = (await res.json().catch(() => ({}))) as ErrorBody;
  const problems = problemsOf(body.detail);
  return new ApiError(describe(res, path, detailText(body, problems), typeof body.error?.message === "string"), {
    status: res.status,
    code: body.error?.code,
    field: body.error?.field,
    params: body.error?.params,
    errors: problems,
  });
}

const configuredToken = (): string | null => import.meta.env.VITE_API_TOKEN || null;
let sessionTokenRequest: Promise<string> | null = null;

function fetchSessionToken(): Promise<string> {
  if (!sessionTokenRequest) {
    sessionTokenRequest = (async () => {
      const res = await send("GET", SESSION_PATH, undefined, {});
      if (!res.ok) throw await failureOf(res, SESSION_PATH);
      return ((await res.json()) as { token: string }).token;
    })().catch((e: unknown) => {
      sessionTokenRequest = null; // a failed lookup must not be cached
      throw e;
    });
  }
  return sessionTokenRequest;
}

async function authorizedSend(method: HttpMethod, path: string, options: RequestOptions): Promise<Response> {
  const token = configuredToken() ?? (await fetchSessionToken());
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  return send(method, path, headers, options);
}

async function reply(method: HttpMethod, path: string, options: RequestOptions): Promise<Response> {
  let res = await authorizedSend(method, path, options);
  if (res.status === STATUS_UNAUTHORIZED && configuredToken() === null) {
    sessionTokenRequest = null;
    res = await authorizedSend(method, path, options);
  }
  if (!res.ok) throw await failureOf(res, path);
  return res;
}

/** Call the API and return the parsed JSON reply, or throw an `ApiError`. */
export async function request<T>(method: HttpMethod, path: string, options: RequestOptions = {}): Promise<T> {
  return (await (await reply(method, path, options)).json()) as T;
}

/** Call the API and return the reply as text, for one that is not a single JSON value. */
export async function requestText(method: HttpMethod, path: string, options: RequestOptions = {}): Promise<string> {
  return (await reply(method, path, options)).text();
}
