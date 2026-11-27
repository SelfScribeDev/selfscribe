/**
 * The colour words a view's rules take (D259): the same words and colours as a map's lines
 * (`map/parse.ts` COLORS), kept here so a data view need not load the map to read a rule.
 */
export const COLOR_WORDS: Record<string, string> = {
  red: "#e5484d",
  orange: "#f76b15",
  amber: "#ffb224",
  yellow: "#f5d90a",
  lime: "#99d52a",
  green: "#30a46c",
  teal: "#12a594",
  cyan: "#05a2c2",
  blue: "#0090ff",
  indigo: "#3e63dd",
  purple: "#8e4ec6",
  pink: "#d6409f",
  brown: "#ad7f58",
  gray: "#8b8d98",
  grey: "#8b8d98",
  black: "#1c2024",
};
