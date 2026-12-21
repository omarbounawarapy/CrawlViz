/**
 * Numbers written into SVG path data. They are machine syntax, not text for people, so they
 * never go through the locale: a French "12,5" would break the path.
 */

const PATH_DECIMALS = 10;

/** `value` rounded to one decimal, as SVG path syntax: 1234.56 is "1234.6", 12 is "12". */
export function svgNumber(value: number): string {
  const rounded = Math.round(value * PATH_DECIMALS) / PATH_DECIMALS;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}
