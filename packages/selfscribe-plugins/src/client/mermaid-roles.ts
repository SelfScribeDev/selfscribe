/**
 * The colours of Mermaid's `auto` theme, each a CSS expression of the page's tokens.
 *
 * Mermaid writes colours into its SVG, so a diagram drawn on a light page stays light when the
 * page turns dark, and an export drawn in the app's theme keeps it. To follow the page the way
 * the other diagrams do, each colour the theme gives Mermaid has a role here; after drawing,
 * the colour is replaced by `var(--selfp-mm-ROLE, colour)` and the stylesheet defines the role
 * from the tokens of whatever page the diagram is on. The colour itself stays as the fallback
 * for a diagram saved on its own as an SVG file.
 *
 * No imports: the stylesheet module reads this table too.
 */

export type MermaidBase = "bg" | "fg" | "muted" | "border" | "code" | "accent" | "teal" | "purple" | "success" | "warning" | "danger" | "info";

/** A base colour, or `[a, b, percent of a]`: `a` mixed into `b`. */
export type MermaidRole = MermaidBase | readonly [MermaidBase, MermaidBase, number];

/** Each base colour in CSS, with the same fallbacks as the rest of the plugins' stylesheet. */
export const MERMAID_BASE_CSS: Readonly<Record<MermaidBase, string>> = {
  bg: "var(--selfp-bg)",
  fg: "var(--selfp-fg)",
  muted: "var(--selfp-muted)",
  border: "var(--selfp-border)",
  code: "var(--selfp-well)",
  accent: "var(--selfp-accent)",
  teal: "var(--syn-style,#28698a)",
  purple: "var(--syn-directive,#7a4a9a)",
  success: "var(--ui-success,#2f7d4a)",
  warning: "var(--selfp-warning)",
  danger: "var(--selfp-danger)",
  info: "var(--ui-info,var(--selfp-accent))",
};

/** Series colours (pie slices, git branches, mind-map and timeline sections), in order. */
export const MERMAID_PALETTE: readonly MermaidBase[] = ["accent", "success", "warning", "purple", "teal", "danger", "info"];

const soft = (c: MermaidBase): MermaidRole => [c, "bg", 20];
const edge = (c: MermaidBase): MermaidRole => [c, "bg", 62];

/** Mermaid's `base` theme variables and the role each one takes. */
export const MERMAID_VARIABLES: Readonly<Record<string, MermaidRole>> = (() => {
  const v: Record<string, MermaidRole> = {
    background: "bg",
    primaryColor: soft("accent"),
    primaryTextColor: "fg",
    primaryBorderColor: edge("accent"),
    secondaryColor: soft("teal"),
    secondaryTextColor: "fg",
    secondaryBorderColor: edge("teal"),
    tertiaryColor: "code",
    tertiaryTextColor: "fg",
    tertiaryBorderColor: "border",
    lineColor: "muted",
    textColor: "fg",
    mainBkg: soft("accent"),
    nodeBorder: edge("accent"),
    nodeTextColor: "fg",
    clusterBkg: ["fg", "bg", 4],
    clusterBorder: "border",
    titleColor: "fg",
    edgeLabelBackground: "bg",
    noteBkgColor: soft("warning"),
    noteTextColor: "fg",
    noteBorderColor: ["warning", "bg", 50],
    // Sequence
    actorBkg: soft("accent"),
    actorBorder: edge("accent"),
    actorTextColor: "fg",
    actorLineColor: "muted",
    signalColor: "fg",
    signalTextColor: "fg",
    labelBoxBkgColor: soft("accent"),
    labelBoxBorderColor: edge("accent"),
    labelTextColor: "fg",
    loopTextColor: "fg",
    activationBkgColor: soft("teal"),
    activationBorderColor: edge("teal"),
    sequenceNumberColor: "bg",
    // Gantt
    sectionBkgColor: ["accent", "bg", 8],
    altSectionBkgColor: "bg",
    sectionBkgColor2: ["teal", "bg", 8],
    taskBkgColor: ["accent", "bg", 50],
    taskBorderColor: "accent",
    taskTextColor: "fg",
    taskTextLightColor: "fg",
    taskTextOutsideColor: "fg",
    taskTextDarkColor: "fg",
    activeTaskBkgColor: ["teal", "bg", 50],
    activeTaskBorderColor: "teal",
    doneTaskBkgColor: ["fg", "bg", 14],
    doneTaskBorderColor: "muted",
    critBkgColor: ["danger", "bg", 50],
    critBorderColor: "danger",
    gridColor: "border",
    todayLineColor: "danger",
    // State
    labelColor: "fg",
    altBackground: ["fg", "bg", 4],
    // ER and class
    attributeBackgroundColorOdd: "bg",
    attributeBackgroundColorEven: ["fg", "bg", 4],
    rowOdd: "bg",
    rowEven: ["fg", "bg", 4],
    classText: "fg",
    // Pie
    pieStrokeColor: "bg",
    pieOuterStrokeColor: "border",
    pieTitleTextColor: "fg",
    pieSectionTextColor: "bg",
    pieLegendTextColor: "fg",
    // Git graph
    commitLabelColor: "fg",
    commitLabelBackground: "code",
    tagLabelColor: "fg",
    tagLabelBackground: soft("warning"),
    tagLabelBorder: ["warning", "bg", 50],
  };
  MERMAID_PALETTE.forEach((c, i) => {
    v[`pie${i + 1}`] = c;
    v[`git${i}`] = c;
    v[`gitInv${i}`] = c;
    v[`gitBranchLabel${i}`] = "bg";
  });
  // Mind maps and timelines colour their sections with cScale.
  for (let i = 0; i < 12; i++) {
    const c = MERMAID_PALETTE[i % MERMAID_PALETTE.length] ?? "accent";
    v[`cScale${i}`] = [c, "bg", 36];
    v[`cScaleLabel${i}`] = "fg";
    v[`cScalePeer${i}`] = [c, "bg", 70];
  }
  return v;
})();

/** The custom property name of a role: `accent`, `accent-bg-20`. */
export function mermaidRoleName(role: MermaidRole): string {
  return typeof role === "string" ? role : `${role[0]}-${role[1]}-${role[2]}`;
}

/** A role in CSS, from the page's tokens. */
export function mermaidRoleCss(role: MermaidRole): string {
  if (typeof role === "string") return MERMAID_BASE_CSS[role];
  return `color-mix(in srgb,${MERMAID_BASE_CSS[role[0]]} ${role[2]}%,${MERMAID_BASE_CSS[role[1]]})`;
}

/** The stylesheet's definitions of every role, on Mermaid blocks. */
export const MERMAID_ROLES_CSS: string = (() => {
  const seen = new Map<string, string>();
  for (const role of Object.values(MERMAID_VARIABLES)) seen.set(mermaidRoleName(role), mermaidRoleCss(role));
  return `.selfp-mermaid{${[...seen].map(([name, css]) => `--selfp-mm-${name}:${css}`).join(";")}}`;
})();
