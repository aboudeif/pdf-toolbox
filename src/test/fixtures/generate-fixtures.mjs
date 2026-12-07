// Generates the checked-in binary edge-case fixtures in ./binary/.
// Run once from the repo root:  node src/test/fixtures/generate-fixtures.mjs
// Requires /tmp/photo.jpg (800x600 JPEG, made with PIL) for image-only.pdf
// and /tmp/photo-small.png (400x300 PNG) for png-image.pdf.
// Every fixture is verified here after writing: each must load in pdf-lib
// except malformed.pdf, which must fail to load.
import { readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, degrees, rgb } from "@cantoo/pdf-lib";

const dir = dirname(fileURLToPath(import.meta.url));
const outDir = join(dir, "binary");
mkdirSync(outDir, { recursive: true });

const FIXTURE_DATE = new Date("2026-01-01T00:00:00Z");

async function baseDoc() {
  const doc = await PDFDocument.create();
  doc.setCreationDate(FIXTURE_DATE);
  doc.setModificationDate(FIXTURE_DATE);
  return doc;
}

async function addTextPage(doc, text, rotate) {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  if (rotate) page.setRotation(degrees(rotate));
  page.drawText(text, { x: 50, y: 700, size: 24, font, color: rgb(0, 0, 0) });
  return page;
}

// 1. Encrypted PDF — password "test123" (test-only throwaway, also in README.md).
{
  const doc = await baseDoc();
  await addTextPage(doc, "Encrypted page");
  doc.encrypt({ userPassword: "test123", ownerPassword: "owner123" });
  writeFileSync(
    join(outDir, "encrypted.pdf"),
    await doc.save({ useObjectStreams: true }),
  );
}

// 2. Image-only PDF — one full-page JPEG, no text at all.
{
  const jpeg = readFileSync("/tmp/photo.jpg");
  const doc = await baseDoc();
  const image = await doc.embedJpg(jpeg);
  const page = doc.addPage([612, 792]);
  page.drawImage(image, { x: 0, y: 0, width: 612, height: 792 });
  writeFileSync(
    join(outDir, "image-only.pdf"),
    await doc.save({ useObjectStreams: true }),
  );
}

// 2b. PNG-image PDF — one full-page PNG (FlateDecode) image, no text.
// Smart compress must skip it (only DCTDecode JPEGs are re-encoded).
{
  const png = readFileSync("/tmp/photo-small.png");
  const doc = await baseDoc();
  const image = await doc.embedPng(png);
  const page = doc.addPage([612, 792]);
  page.drawImage(image, { x: 0, y: 0, width: 612, height: 792 });
  writeFileSync(
    join(outDir, "png-image.pdf"),
    await doc.save({ useObjectStreams: true }),
  );
}

// 3. Rotated-page PDF — page 1 rotated 90 degrees, page 2 normal.
{
  const doc = await baseDoc();
  await addTextPage(doc, "Rotated page 1", 90);
  await addTextPage(doc, "Page 2");
  writeFileSync(
    join(outDir, "rotated.pdf"),
    await doc.save({ useObjectStreams: true }),
  );
}

// 4. Malformed PDF — valid `%PDF-` header, garbage body.
// NOTE: plain truncation does NOT work as a malformed fixture: the fork's
// truncated-PDF recovery loads even 5% of a file. A valid header followed
// by garbage makes pdf-lib throw while still passing the magic-byte check —
// the "valid header but structurally corrupt" edge case (doc 02 §6).
{
  const malformed = Buffer.from(`%PDF-1.7\n${"x".repeat(500)}\n`);
  try {
    // NOTE: load() alone returns a document here — the failure only shows
    // when the page tree is touched, which is why the engine validates
    // with getPageCount() after loading.
    const broken = await PDFDocument.load(malformed);
    broken.getPageCount();
    throw new Error("malformed.pdf loaded successfully — it must fail to load");
  } catch (error) {
    if (error.message.includes("must fail to load")) throw error;
    console.log(
      `malformed.pdf: unusable as intended (${error.constructor.name})`,
    );
  }
  writeFileSync(join(outDir, "malformed.pdf"), malformed);
}

// 5. Real-world-style export — 4 pages, mixed fonts, headings, table grid,
//    footer text and metadata, A4 + Letter page sizes.
{
  const doc = await baseDoc();
  doc.setTitle("Quarterly Report — Example Export");
  doc.setAuthor("Example Author");
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const times = await doc.embedFont(StandardFonts.TimesRoman);
  const sizes = [
    [595.28, 841.89],
    [612, 792],
    [595.28, 841.89],
    [612, 792],
  ];
  for (let p = 0; p < 4; p++) {
    const page = doc.addPage(sizes[p]);
    page.drawText(`Quarterly Report — Section ${p + 1}`, {
      x: 48,
      y: sizes[p][1] - 60,
      size: 20,
      font: helveticaBold,
    });
    page.drawText(
      "This paragraph stands in for body copy from a word processor export. ".repeat(
        4,
      ),
      {
        x: 48,
        y: sizes[p][1] - 110,
        size: 11,
        font: times,
        maxWidth: sizes[p][0] - 96,
      },
    );
    // Table-like grid.
    for (let r = 0; r < 6; r++) {
      const y = sizes[p][1] - 220 - r * 26;
      page.drawRectangle({
        x: 48,
        y,
        width: sizes[p][0] - 96,
        height: 24,
        borderColor: rgb(0.6, 0.6, 0.6),
        borderWidth: 0.5,
      });
      page.drawText(`Row ${r + 1} — item ${p + 1}.${r + 1}`, {
        x: 56,
        y: y + 8,
        size: 10,
        font: helvetica,
      });
    }
    page.drawText(`Page ${p + 1} of 4 — Example Export`, {
      x: 48,
      y: 36,
      size: 9,
      font: helvetica,
    });
  }
  writeFileSync(
    join(outDir, "real-world-export.pdf"),
    await doc.save({ useObjectStreams: true }),
  );
}

// Verify: everything loads except malformed.pdf; report sizes.
let total = 0;
for (const name of [
  "encrypted.pdf",
  "image-only.pdf",
  "png-image.pdf",
  "rotated.pdf",
  "malformed.pdf",
  "real-world-export.pdf",
]) {
  const bytes = readFileSync(join(outDir, name));
  total += bytes.length;
  console.log(`${name}: ${bytes.length} bytes`);
  if (name === "malformed.pdf") {
    try {
      const broken = await PDFDocument.load(bytes);
      broken.getPageCount();
      throw new Error(
        "malformed.pdf loaded successfully — it must fail to load",
      );
    } catch (error) {
      if (error.message.includes("must fail to load")) throw error;
    }
  } else if (name === "encrypted.pdf") {
    const probe = await PDFDocument.load(bytes, { ignoreEncryption: true });
    if (!probe.isEncrypted)
      throw new Error("encrypted.pdf is not detected as encrypted");
    const opened = await PDFDocument.load(bytes, { password: "test123" });
    console.log(
      `  encrypted.pdf opens with password, pages: ${opened.getPageCount()}`,
    );
  } else {
    const loaded = await PDFDocument.load(bytes, { updateMetadata: false });
    console.log(`  loads OK, pages: ${loaded.getPageCount()}`);
  }
}
console.log(`total fixture size: ${total} bytes (limit 1 MB)`);
if (total > 1024 * 1024)
  throw new Error("Fixture directory exceeds the 1 MB budget");
