/**
 * Regenerates the small deterministic E2E fixtures in this folder.
 *
 * Run from the project root: `node e2e/fixtures/generate-fixtures.mjs`
 * Uses the same fixed texts as the Vitest generator
 * (`src/test/fixtures/generate.ts`) so page-count/text assertions agree
 * between the two suites. Fixtures are pinned to 2026-01-01T00:00:00Z.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  StandardFonts,
  rgb,
} from "@cantoo/pdf-lib";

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

// font-embedded.pdf: one page whose text is shown with a genuinely
// embedded font program (DejaVuSans subsetted to printable ASCII, from
// src/test/fixtures/tiny-many.ttf) that has far more glyphs than the
// shown "Hello" uses — so Smart font subsetting saves real bytes.
// Built with the low-level API, mirroring makeUsedFontPdf in
// src/test/fixtures/generate.ts (pdf-lib's embedFont refuses custom
// fonts without a fontkit instance).
async function makeFontEmbeddedPdf() {
  const ttf = readFileSync(
    join(outDir, "../../src/test/fixtures/tiny-many.ttf"),
  );
  const doc = await PDFDocument.create();
  doc.setCreationDate(FIXTURE_DATE);
  doc.setModificationDate(FIXTURE_DATE);
  const context = doc.context;

  const fontStreamRef = context.register(
    context.stream(ttf, { Length1: PDFNumber.of(ttf.byteLength) }),
  );
  const descriptor = PDFDict.withContext(context);
  descriptor.set(PDFName.of("Type"), PDFName.of("FontDescriptor"));
  descriptor.set(PDFName.of("FontName"), PDFName.of("DejaVuSans"));
  descriptor.set(PDFName.of("Flags"), PDFNumber.of(4));
  descriptor.set(PDFName.of("ItalicAngle"), PDFNumber.of(0));
  descriptor.set(PDFName.of("Ascent"), PDFNumber.of(1901));
  descriptor.set(PDFName.of("Descent"), PDFNumber.of(-483));
  descriptor.set(PDFName.of("CapHeight"), PDFNumber.of(1493));
  descriptor.set(PDFName.of("StemV"), PDFNumber.of(87));
  descriptor.set(PDFName.of("FontFile2"), fontStreamRef);
  const descriptorRef = context.register(descriptor);

  const cmap = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<00> <FF>
endcodespacerange
4 beginbfchar
<48> <0048>
<65> <0065>
<6C> <006C>
<6F> <006F>
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end
`;
  const cmapRef = context.register(
    context.stream(new TextEncoder().encode(cmap)),
  );

  const fontDict = PDFDict.withContext(context);
  fontDict.set(PDFName.of("Type"), PDFName.of("Font"));
  fontDict.set(PDFName.of("Subtype"), PDFName.of("TrueType"));
  fontDict.set(PDFName.of("BaseFont"), PDFName.of("DejaVuSans"));
  fontDict.set(PDFName.of("FontDescriptor"), descriptorRef);
  fontDict.set(PDFName.of("ToUnicode"), cmapRef);
  const fontDictRef = context.register(fontDict);

  const page = doc.addPage([612, 792]);
  const resources = page.node.Resources();
  let fonts = resources?.lookupMaybe(PDFName.of("Font"), PDFDict);
  if (!fonts && resources) {
    fonts = PDFDict.withContext(context);
    resources.set(PDFName.of("Font"), fonts);
  }
  fonts?.set(PDFName.of("F2"), fontDictRef);
  const contentRef = context.register(
    context.stream(new TextEncoder().encode("BT /F2 24 Tf (Hello) Tj ET\n")),
  );
  page.node.addContentStream(contentRef);
  return doc.save();
}

{
  const bytes = await makeFontEmbeddedPdf();
  writeFileSync(join(outDir, "font-embedded.pdf"), bytes);
  console.log(`font-embedded.pdf: 1 page, ${bytes.length} bytes`);
}
