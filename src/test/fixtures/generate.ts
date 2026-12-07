/**
 * Deterministic fixture generator (tests only).
 *
 * Builds small PDFs with @cantoo/pdf-lib and fixed literal text/page
 * counts, pinned to 2026-01-01T00:00:00Z so output is stable. Tests assert
 * against the fixed text and page counts independently — fixtures are
 * never generated from the code under test.
 */

import { PDFDocument, StandardFonts, degrees, rgb } from "@cantoo/pdf-lib";

export const FIXTURE_DATE = new Date("2026-01-01T00:00:00Z");

export interface FixturePageSpec {
  /** Literal text drawn on the page, e.g. "Page A-1". */
  text: string;
  width?: number;
  height?: number;
  rotate?: 0 | 90 | 180 | 270;
}

export interface MakePdfOptions {
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
}

export async function makePdf(
  pages: FixturePageSpec[],
  opts: MakePdfOptions = {},
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setCreationDate(FIXTURE_DATE);
  doc.setModificationDate(FIXTURE_DATE);
  if (opts.title !== undefined) doc.setTitle(opts.title);
  if (opts.author !== undefined) doc.setAuthor(opts.author);
  if (opts.creator !== undefined) doc.setCreator(opts.creator);
  if (opts.producer !== undefined) doc.setProducer(opts.producer);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const spec of pages) {
    const page = doc.addPage([spec.width ?? 612, spec.height ?? 792]);
    if (spec.rotate) page.setRotation(degrees(spec.rotate));
    page.drawText(spec.text, {
      x: 50,
      y: 700,
      size: 24,
      font,
      color: rgb(0, 0, 0),
    });
  }
  return doc.save({ useObjectStreams: true });
}

/** Two pages with the known texts "Page A-1" and "Page A-2". */
export function makeTwoPagePdf(): Promise<Uint8Array> {
  return makePdf([{ text: "Page A-1" }, { text: "Page A-2" }]);
}

/** One page with the known text "Page B-1". */
export function makeOnePagePdf(): Promise<Uint8Array> {
  return makePdf([{ text: "Page B-1" }]);
}

/** Five pages, "Page C-1" … "Page C-5", for split tests. */
export function makeFivePagePdf(): Promise<Uint8Array> {
  return makePdf([
    { text: "Page C-1" },
    { text: "Page C-2" },
    { text: "Page C-3" },
    { text: "Page C-4" },
    { text: "Page C-5" },
  ]);
}
