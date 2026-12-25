/** Whether a media query holds now; `otherwise` where the browser cannot say, as in tests without a screen. */
export function matchesMedia(query: string, otherwise = false): boolean {
  return typeof window.matchMedia === "function" ? window.matchMedia(query).matches : otherwise;
}
