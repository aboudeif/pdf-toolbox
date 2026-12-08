/**
 * Output-file naming (doc 02 FR-B6/FR-F6): the single home of the
 * `<base>-merged.pdf`, `<base>-compressed.pdf`, `<base>-p<first>-<last>.pdf`
 * and split-ZIP name conventions.
 *
 * Pure string helpers — no pdf-lib, no DOM — so the UI tools can import
 * them without pulling the PDF engine into the first paint. (That is why
 * MergeTool/SplitTool used to re-implement the strip-`.pdf` regex inline,
 * and the engine had a third copy.)
 */

/** File stem: the name without a trailing `.pdf` (case-insensitive). */
export function stripPdfSuffix(name: string): string {
  return name.toLowerCase().endsWith(".pdf")
    ? name.slice(0, -".pdf".length)
    : name;
}

/** Append `.pdf` when the name does not already end with it. */
export function ensurePdfSuffix(name: string): string {
  return name.toLowerCase().endsWith(".pdf") ? name : `${name}.pdf`;
}

/** Default merge output name for a first file: `<first>-merged.pdf`. */
export function mergedOutputName(firstFileName: string): string {
  return `${stripPdfSuffix(firstFileName)}-merged.pdf`;
}

/** Default compress output name: `<file>-compressed.pdf`. */
export function compressedOutputName(fileName: string): string {
  return `${stripPdfSuffix(fileName)}-compressed.pdf`;
}

/** Default ZIP name for a multi-file split result: `<source>-split.zip`. */
export function splitZipName(sourceName: string): string {
  return `${stripPdfSuffix(sourceName)}-split.zip`;
}

/** Default ZIP name for an extract split result: `<source>-extract.zip`. */
export function extractZipName(sourceName: string): string {
  return `${stripPdfSuffix(sourceName)}-extract.zip`;
}
