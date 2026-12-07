/**
 * Test-only text extraction via pdfjs-dist (legacy Node build).
 * pdf-lib cannot extract text, so per-page text assertions go through
 * PDF.js. Node only — never imported by shipped code.
 */

import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

const STANDARD_FONT_DATA_URL = new URL(
  "../../../node_modules/pdfjs-dist/standard_fonts/",
  import.meta.url,
).toString();

export async function extractPageTexts(bytes: Uint8Array): Promise<string[]> {
  // NOTE: pdfjs-dist 6.5.438 has no `isEvalSupported` option at all — the
  // eval-based font path it used to disable was removed upstream, so there
  // is nothing to switch off here.
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
  });
  const pdf = await loadingTask.promise;
  try {
    const texts: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      texts.push(
        content.items.map((item) => ("str" in item ? item.str : "")).join(" "),
      );
    }
    return texts;
  } finally {
    await loadingTask.destroy();
  }
}
