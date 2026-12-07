/**
 * Regenerates the small deterministic E2E fixtures in this folder.
 *
 * Run from the project root: `node e2e/fixtures/generate-fixtures.mjs`
 * Uses the same fixed texts as the Vitest generator
 * (`src/test/fixtures/generate.ts`) so page-count/text assertions agree
 * between the two suites. Fixtures are pinned to 2026-01-01T00:00:00Z.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, rgb } from "@cantoo/pdf-lib";

const FIXTURE_DATE = new Date("2026-01-01T00:00:00Z");
const outDir = dirname(fileURLToPath(import.meta.url));

async function makePdf(texts) {
  const doc = await PDFDocument.create();
  doc.setCreationDate(FIXTURE_DATE);
  doc.setModificationDate(FIXTURE_DATE);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const text of texts) {
    const page = doc.addPage([612, 792]);
    page.drawText(text, { x: 50, y: 700, size: 24, font, color: rgb(0, 0, 0) });
  }
  return doc.save({ useObjectStreams: true });
}

const fixtures = {
  "two-page.pdf": ["Page A-1", "Page A-2"],
  "three-page.pdf": ["Page D-1", "Page D-2", "Page D-3"],
  "one-page.pdf": ["Page B-1"],
  "five-page.pdf": ["Page C-1", "Page C-2", "Page C-3", "Page C-4", "Page C-5"],
  "ten-page.pdf": Array.from({ length: 10 }, (_, i) => `Page E-${i + 1}`),
};

for (const [name, texts] of Object.entries(fixtures)) {
  const bytes = await makePdf(texts);
  writeFileSync(join(outDir, name), bytes);
  console.log(`${name}: ${texts.length} pages, ${bytes.length} bytes`);
}
