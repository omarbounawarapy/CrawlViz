import { colors, type ThemeName } from "./tokens";

/** What the reader can choose: a plate, or to follow the system. */
export const THEME_CHOICES = ["light", "dark", "system"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

// index.html reads the same key before the first paint, so a dark page never flashes light.
const STORAGE_KEY = "crawlviz-theme";
const DARK_SYSTEM = "(prefers-color-scheme: dark)";

const isChoice = (value: unknown): value is ThemeChoice => THEME_CHOICES.some((choice) => choice === value);

/** The theme the page shows now, as the reader chose it; light until they choose. */
export function getThemeChoice(): ThemeChoice {
  const current = document.documentElement.dataset.theme;
  return isChoice(current) ? current : "light";
}

/** Show a theme and remember it. Where storage is blocked it lasts until the page closes. */
export function chooseTheme(choice: ThemeChoice): void {
  document.documentElement.dataset.theme = choice;
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch (error) {
    console.warn("The theme could not be saved, so it applies to this visit only.", error);
  }
}

function activeTheme(): ThemeName {
  const choice = getThemeChoice();
  if (choice !== "system") return choice;
  return window.matchMedia(DARK_SYSTEM).matches ? "dark" : "light";
}

/** The colour values on screen now, for a canvas, which cannot read custom properties. */
export const activeColors = () => colors[activeTheme()];

/** Calls `onChange` when the colours on screen change; returns the function that stops it. */
export function watchTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const system = typeof window.matchMedia === "function" ? window.matchMedia(DARK_SYSTEM) : null;
  system?.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    system?.removeEventListener("change", onChange);
  };
}
