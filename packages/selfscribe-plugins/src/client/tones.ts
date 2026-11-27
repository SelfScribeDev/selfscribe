/**
 * Six colours that read on a light page and a dark one, in the order the things of a small
 * block (anatomy, layers, nest, scale, versus) take them.
 */
export const TONES = ["#2f6fde", "#1f9d6b", "#d9822b", "#8b5cf6", "#0e9aa7", "#d64562"] as const;
export const tone = (i: number): string => TONES[((i % TONES.length) + TONES.length) % TONES.length] as string;

/** The lines of a block's source that say something, with their numbers, tabs as two spaces. */
export function linesOf(source: string): { text: string; line: number }[] {
  return source
    .split(/\r?\n/)
    .map((raw, i) => ({ text: raw.replace(/\t/g, "  ").replace(/\s+$/, ""), line: i + 1 }))
    .filter((l) => l.text.trim() !== "");
}

/** `# Title` as a caption, or null. */
export const titleOf = (text: string): string | null => (/^#\s+\S/.test(text) ? text.replace(/^#\s+/, "") : null);

/** The cells of a line, split at ` | ` (a bar with a space each side, or at an end). */
export const cellsOf = (text: string): string[] => text.split(/\s+\|\s+|\s+\|$|^\|\s+/).map((c) => c.trim());
