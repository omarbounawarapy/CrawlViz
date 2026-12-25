import { UnreachableError } from "./http";

/** What a failed request says to the reader. Only a backend that did not answer needs starting. */
export function failureText(reason: unknown): string {
  const text = reason instanceof Error ? reason.message : String(reason);
  return reason instanceof UnreachableError
    ? `${text} Check that it is running (make dev-backend), then try again.`
    : text;
}
