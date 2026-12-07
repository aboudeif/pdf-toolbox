// @vitest-environment node
import { readFileSync } from "node:fs";

import { PDFDict, PDFDocument, PDFName, PDFNumber, rgb } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { makePdf } from "../../test/fixtures/generate";
import { readBinaryFixture } from "../../test/fixtures/helpers";
import { analyzePdfSize } from "./breakdown";
import { PdfError } from "./errors";

/**
 * Tiny valid TTF (DejaVuSans subsetted with fontTools to the glyphs in
 * "Hello ", 4,324 bytes) so the embedded-font case stays small and
 * portable instead of depending on a system font.
 */
function readTinyTtf(): Uint8Array {
  return new Uint8Array(
    readFileSync(new URL("../../test/fixtures/tiny.ttf", import.meta.url)),
  );
}

/**
 * Build a PDF with a genuinely embedded font program — without fontkit,
 * which the repo does not depend on (pdf-lib's `embedFont` refuses custom
 * fonts unless a fontkit instance is registered). The font program stream
 * is wired the way a real producer wires it: Font dict → FontDescriptor
 * → FontFile2 stream, and the font dict is registered in the page's
 * Resources /Font dictionary. The text on the page itself uses a standard
 * font; the embedded font is present as a real, referenced font program.
 */
async function makeEmbeddedFontPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const context = doc.context;
  const ttf = readTinyTtf();

  const fontStreamRef = context.register(
    context.stream(ttf, {
      Length1: PDFNumber.of(ttf.byteLength),
    }),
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

  const fontDict = PDFDict.withContext(context);
  fontDict.set(PDFName.of("Type"), PDFName.of("Font"));
  fontDict.set(PDFName.of("Subtype"), PDFName.of("TrueType"));
  fontDict.set(PDFName.of("BaseFont"), PDFName.of("DejaVuSans"));
  fontDict.set(PDFName.of("FontDescriptor"), descriptorRef);
  const fontDictRef = context.register(fontDict);

  const page = doc.addPage([612, 792]);
  page.drawText("Hello", { x: 50, y: 700, size: 24, color: rgb(0, 0, 0) });
  const resources = page.node.Resources();
  const fonts = resources?.lookupMaybe(PDFName.of("Font"), PDFDict);
  fonts?.set(PDFName.of("F2"), fontDictRef);
  return doc.save();
}

describe("analyzePdfSize", () => {
  it("counts an embedded font program under fontsBytes", async () => {
    const bytes = await makeEmbeddedFontPdf();
    const breakdown = await analyzePdfSize(bytes);

    expect(breakdown.totalBytes).toBe(bytes.byteLength);
    expect(breakdown.fontsBytes).toBeGreaterThan(0);
    expect(breakdown.imagesBytes).toBe(0);
    expect(breakdown.imageCount).toBe(0);
    expect(breakdown.fonts).toHaveLength(1);
    expect(breakdown.fonts[0]?.name).toContain("DejaVuSans");
    expect(breakdown.fonts[0]?.fontFileKind).toBe("FontFile2");
    expect(breakdown.fonts[0]?.streamBytes).toBe(breakdown.fontsBytes);
    expect(
      breakdown.fontsBytes + breakdown.imagesBytes + breakdown.otherBytes,
    ).toBe(breakdown.totalBytes);
  });

  it("counts an embedded JPEG under imagesBytes", async () => {
    const bytes = readBinaryFixture("image-only.pdf");
    const breakdown = await analyzePdfSize(bytes);

    expect(breakdown.totalBytes).toBe(bytes.byteLength);
    expect(breakdown.imagesBytes).toBeGreaterThan(0);
    expect(breakdown.imageCount).toBeGreaterThanOrEqual(1);
    expect(breakdown.fontsBytes).toBe(0);
    expect(breakdown.fonts).toHaveLength(0);
    expect(
      breakdown.fontsBytes + breakdown.imagesBytes + breakdown.otherBytes,
    ).toBe(breakdown.totalBytes);
  });

  it("reports zero fonts and images for a text-only PDF with standard fonts", async () => {
    const bytes = await makePdf([{ text: "Page A-1" }]);
    const breakdown = await analyzePdfSize(bytes);

    expect(breakdown.totalBytes).toBe(bytes.byteLength);
    expect(breakdown.fontsBytes).toBe(0);
    expect(breakdown.imagesBytes).toBe(0);
    expect(breakdown.imageCount).toBe(0);
    expect(breakdown.fonts).toHaveLength(0);
    expect(breakdown.otherBytes).toBe(breakdown.totalBytes);
  });

  it("throws the typed PdfError for an encrypted PDF without a password", async () => {
    const bytes = readBinaryFixture("encrypted.pdf");
    await expect(analyzePdfSize(bytes)).rejects.toMatchObject({
      code: "ENCRYPTED_NO_PASSWORD",
    });
    await expect(analyzePdfSize(bytes)).rejects.toBeInstanceOf(PdfError);
  });

  it("analyses an encrypted PDF once the password is supplied", async () => {
    const bytes = readBinaryFixture("encrypted.pdf");
    const breakdown = await analyzePdfSize(bytes, { password: "test123" });

    expect(breakdown.totalBytes).toBe(bytes.byteLength);
    expect(breakdown.fontsBytes).toBe(0);
    expect(breakdown.imagesBytes).toBe(0);
    expect(breakdown.otherBytes).toBe(breakdown.totalBytes);
  });
});
