/** Percent codes as the letters they stand for. */
export function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text; // a percent sign that starts no code
  }
}

/** A page by the last part of its address, as a reader writes it: "Bade Wurttemberg" for ".../wiki/Bade_Wurttemberg". */
export function pageName(url: string): string {
  const last = url.split("/").filter(Boolean).at(-1) ?? url;
  return decoded(last).replace(/_/g, " ");
}
