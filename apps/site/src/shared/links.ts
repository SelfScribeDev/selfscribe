// Cross-references in spec prose ("02 §4", "D41") and where they point. The client turns
// them into links after load; the anchors are the heading ids the build assigns.

/** Spec file number to page file. */
export const SPEC_FILES: Readonly<Record<string, string>> = {
  '01': '01-kernel.html',
  '02': '02-rules.html',
  '03': '03-pipeline.html',
  '04': '04-targets-plugins.html',
  '05': '05-workbook-project.html',
  '06': '06-editor.html',
};

/** Matches "02 §4" (section reference) or "D41" (decision reference). */
export const XREF = /\b(0[1-6]) §(\d+)\b|\bD(\d{1,3})\b/g;

/** The relative URL a cross-reference match points to, or null. */
export function xrefHref(m: RegExpExecArray, maxDecision: number): string | null {
  if (m[1] !== undefined && m[2] !== undefined) {
    const file = SPEC_FILES[m[1]];
    return file ? `${file}#s${m[2]}` : null;
  }
  if (m[3] !== undefined) {
    const n = Number(m[3]);
    return n >= 1 && n <= maxDecision ? `decisions.html#d${n}` : null;
  }
  return null;
}
