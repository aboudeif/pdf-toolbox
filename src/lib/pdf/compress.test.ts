// @vitest-environment node
import {
  decodePDFRawStream,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFStream,
} from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import {
  makePdf,
  makeTwoPagePdf,
  makeUsedFontPdf,
} from "../../test/fixtures/generate";
import { makeSourceFile, readBinaryFixture } from "../../test/fixtures/helpers";
import { readCmapCodePointToGlyphId } from "../../test/fixtures/cmap";
import { extractPageTexts } from "../../test/fixtures/pdf-text";
import { computeTargetSize } from "./codec";
import type { ImageCodec } from "./codec";
import { COMPRESS_PRESETS, compressPdf } from "./compress";
import type { CompressJob } from "./types";

/** Stub codec: returns a prefix of the input (factor of its length), or null. */
class StubCodec implements ImageCodec {
  private readonly factor: number | null;

  constructor(factor: number | null) {
    this.factor = factor;
  }

  // Fewer parameters than the interface declares is fine: the stub ignores
  // target size and quality.
  async reencode(jpegBytes: Uint8Array): Promise<Uint8Array | null> {
    if (this.factor === null) return null;
    const length = Math.max(1, Math.floor(jpegBytes.length * this.factor));
    return jpegBytes.slice(0, length);
  }
}

function smartJob(preset: "recommended" | "extreme"): CompressJob {
  const settings = COMPRESS_PRESETS[preset];
  return {
    fileId: "x",
    preset,
    mode: settings.mode,
    jpegQuality: settings.jpegQuality,
    downsampleDpi: settings.downsampleDpi,
  };
}

async function pageCount(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc.getPageCount();
}

describe("COMPRESS_PRESETS", () => {
  it("uses the documented final values", () => {
    expect(COMPRESS_PRESETS.recommended).toEqual({
      mode: "smart",
      jpegQuality: 0.85,
      downsampleDpi: 150,
    });
    expect(COMPRESS_PRESETS.extreme).toEqual({
      mode: "smart",
      jpegQuality: 0.7,
      downsampleDpi: 72,
    });
    expect(COMPRESS_PRESETS.low.mode).toBe("quick");
  });
});

describe("computeTargetSize", () => {
  it("leaves images already at or below the target DPI alone", () => {
    // 800 px across an 8.5 in page ≈ 94 DPI — below the 150 DPI target.
    expect(computeTargetSize(800, 600, 150, 612)).toEqual({
      width: 800,
      height: 600,
    });
  });

  it("downscales images above the target DPI, keeping aspect ratio", () => {
    // 2400 px across 8.5 in ≈ 282 DPI → scale to 150 DPI ≈ 0.53.
    expect(computeTargetSize(2400, 1800, 150, 612)).toEqual({
      width: 1275,
      height: 956,
    });
    expect(computeTargetSize(800, 600, 72, 612)).toEqual({
      width: 612,
      height: 459,
    });
  });
});

describe("compressPdf — Quick", () => {
  it("AC-7: a text-only PDF is never returned larger, and text survives either way", async () => {
    const bytes = await makePdf([{ text: "Page A-1" }, { text: "Page A-2" }], {
      title: "To Strip",
    });
    const file = makeSourceFile(bytes, "text.pdf", 2);
    const result = await compressPdf(
      {
        fileId: file.id,
        preset: "low",
        mode: "quick",
        jpegQuality: 0,
        downsampleDpi: 0,
      },
      file,
    );
    // The honesty contract, whichever branch ran: never larger, and the
    // flag always matches what was actually returned.
    expect(result.afterBytes).toBeLessThanOrEqual(result.beforeBytes);
    if (result.usedOriginal) {
      expect(result.afterBytes).toBe(result.beforeBytes);
      expect(result.outputs[0].bytes).toEqual(bytes);
    } else {
      const doc = await PDFDocument.load(result.outputs[0].bytes, {
        updateMetadata: false,
      });
      expect(doc.getTitle()).toBeUndefined();
    }
    expect(await pageCount(result.outputs[0].bytes)).toBe(2);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual([
      "Page A-1",
      "Page A-2",
    ]);
    expect(result.outputs[0].name).toBe("text-compressed.pdf");
    expect(result.imagesProcessed).toBe(0);
    expect(result.skippedImages).toBe(0);
  });

  it("returns the original bytes when the re-save is not smaller", async () => {
    // A re-save lands within a couple of bytes of the input either way, so
    // no real PDF forces this branch deterministically. The branch compares
    // against the caller-declared size, so declare a size the re-save
    // cannot beat and assert the original bytes come back untouched.
    const bytes = await makeTwoPagePdf();
    const file = makeSourceFile(bytes, "text.pdf", 2, { size: 0 });
    const result = await compressPdf(
      {
        fileId: file.id,
        preset: "low",
        mode: "quick",
        jpegQuality: 0,
        downsampleDpi: 0,
      },
      file,
    );
    expect(result.usedOriginal).toBe(true);
    expect(result.outputs[0].bytes).toEqual(bytes);
  });

  it("Quick strips metadata and preserves page count and text when it does shrink", async () => {
    const bytes = readBinaryFixture("real-world-export.pdf");
    const file = makeSourceFile(bytes, "report.pdf", 4);
    const beforeTexts = await extractPageTexts(bytes);
    const result = await compressPdf(
      {
        fileId: file.id,
        preset: "low",
        mode: "quick",
        jpegQuality: 0,
        downsampleDpi: 0,
      },
      file,
    );
    expect(result.afterBytes).toBeLessThanOrEqual(result.beforeBytes);
    expect(await pageCount(result.outputs[0].bytes)).toBe(4);
    if (!result.usedOriginal) {
      const doc = await PDFDocument.load(result.outputs[0].bytes, {
        updateMetadata: false,
      });
      expect(doc.getTitle()).toBeUndefined();
      expect(await extractPageTexts(result.outputs[0].bytes)).toEqual(
        beforeTexts,
      );
    }
  });
});

describe("compressPdf — Smart (stub codec)", () => {
  it("AC-6 shape: re-encodes a JPEG image only when smaller, and shrinks the file", async () => {
    const bytes = readBinaryFixture("image-only.pdf");
    const file = makeSourceFile(bytes, "photo.pdf", 1);
    const result = await compressPdf(
      smartJob("recommended"),
      file,
      new StubCodec(0.5),
    );
    expect(result.imagesProcessed).toBe(1);
    expect(result.skippedImages).toBe(0);
    expect(result.usedOriginal).toBe(false);
    expect(result.afterBytes).toBeLessThan(result.beforeBytes);
    expect(await pageCount(result.outputs[0].bytes)).toBe(1);
  });

  it("keeps the original image when re-encoding would make it larger", async () => {
    const bytes = readBinaryFixture("image-only.pdf");
    const file = makeSourceFile(bytes, "photo.pdf", 1);
    const result = await compressPdf(
      smartJob("recommended"),
      file,
      new StubCodec(2),
    );
    expect(result.imagesProcessed).toBe(0);
    expect(result.skippedImages).toBe(1);
    expect(await pageCount(result.outputs[0].bytes)).toBe(1);
  });

  it("counts a failed decode as skipped, not as an error", async () => {
    const bytes = readBinaryFixture("image-only.pdf");
    const file = makeSourceFile(bytes, "photo.pdf", 1);
    const result = await compressPdf(
      smartJob("extreme"),
      file,
      new StubCodec(null),
    );
    expect(result.imagesProcessed).toBe(0);
    expect(result.skippedImages).toBe(1);
  });

  it("skips FlateDecode (PNG) images", async () => {
    const bytes = readBinaryFixture("png-image.pdf");
    const file = makeSourceFile(bytes, "png.pdf", 1);
    const result = await compressPdf(
      smartJob("recommended"),
      file,
      new StubCodec(0.5),
    );
    expect(result.imagesProcessed).toBe(0);
    expect(result.skippedImages).toBe(1);
  });

  it("finds no images in a text-only PDF", async () => {
    const file = makeSourceFile(await makeTwoPagePdf(), "text.pdf", 2);
    const result = await compressPdf(
      smartJob("recommended"),
      file,
      new StubCodec(0.5),
    );
    expect(result.imagesProcessed).toBe(0);
    expect(result.skippedImages).toBe(0);
    expect(result.afterBytes).toBeLessThanOrEqual(result.beforeBytes);
  });
});

/**
 * Glyph-ID map of the single embedded font program in `bytes`: parse
 * the PDF, take its FontFile2 stream, read its cmap. Used by the CID
 * regression test to prove subsetting kept the original glyph IDs.
 */
async function fontProgramCmap(
  bytes: Uint8Array,
): Promise<Map<number, number>> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    const descriptor = obj.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
    if (!descriptor) continue;
    const stream = descriptor.lookupMaybe(PDFName.of("FontFile2"), PDFStream);
    if (!stream) continue;
    const decoded =
      stream instanceof PDFRawStream
        ? decodePDFRawStream(stream).decode()
        : stream.getContents();
    return readCmapCodePointToGlyphId(decoded);
  }
  throw new Error("no FontFile2 stream found");
}

describe("compressPdf — Smart with font subsetting (real wasm subsetter)", () => {
  /** Real subsetter: harfbuzz wasm loaded from node_modules (node tests). */
  class RealSubsetter {
    private wasmBytes: ArrayBuffer | null = null;

    async subset(
      fontBytes: Uint8Array,
      codePoints: Iterable<number>,
      glyphIds?: Iterable<number>,
    ): Promise<Uint8Array> {
      if (!this.wasmBytes) {
        const { readFileSync } = await import("node:fs");
        const raw = readFileSync(
          new URL(
            "../../../node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm",
            import.meta.url,
          ),
        );
        this.wasmBytes = raw.buffer.slice(
          raw.byteOffset,
          raw.byteOffset + raw.byteLength,
        ) as ArrayBuffer;
      }
      const { subsetFontBytes } = await import("./subsetCore");
      return subsetFontBytes(fontBytes, codePoints, this.wasmBytes, glyphIds);
    }
  }

  /** Stub subsetter: returns a prefix of the input font program. */
  class StubSubsetter {
    async subset(fontBytes: Uint8Array): Promise<Uint8Array> {
      return fontBytes.slice(0, Math.max(1, Math.floor(fontBytes.length / 2)));
    }
  }

  it("subsets an embedded font, shrinks the file, and reports the breakdown", async () => {
    // tiny-many.ttf has far more glyphs than the shown text uses, so
    // real subsetting saves real bytes (tiny.ttf is already minimal).
    const bytes = await makeUsedFontPdf({ text: "Hello", fontFile: "many" });
    const file = makeSourceFile(bytes, "font.pdf", 1);
    const result = await compressPdf(
      smartJob("recommended"),
      file,
      new StubCodec(0.5),
      undefined,
      async () => new RealSubsetter(),
    );

    expect(result.usedOriginal).toBe(false);
    expect(result.afterBytes).toBeLessThan(result.beforeBytes);
    expect(result.fonts).toHaveLength(1);
    expect(result.fonts[0]?.name).toBe("DejaVuSans");
    expect(result.fonts[0]?.skipped).toBe(false);
    expect(result.fonts[0]?.afterBytes).toBeLessThan(
      result.fonts[0]?.beforeBytes ?? 0,
    );
    // The breakdown explains the result: the input was mostly font.
    expect(result.breakdownBefore.fontsBytes).toBeGreaterThan(0);
    expect(result.breakdownBefore.imagesBytes).toBe(0);
    expect(
      result.breakdownBefore.fontsBytes +
        result.breakdownBefore.imagesBytes +
        result.breakdownBefore.otherBytes,
    ).toBe(result.beforeBytes);
    expect(result.breakdownAfter.fontsBytes).toBeLessThan(
      result.breakdownBefore.fontsBytes,
    );
    // The output is still a valid one-page PDF with its text intact.
    expect(await pageCount(result.outputs[0].bytes)).toBe(1);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual(["Hello"]);
  });

  it("leaves a font with unmapped glyphs untouched and says why", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello", extraCodes: [0x01] });
    const file = makeSourceFile(bytes, "font.pdf", 1);
    const result = await compressPdf(
      smartJob("recommended"),
      file,
      new StubCodec(0.5),
      undefined,
      async () => new StubSubsetter(),
    );

    expect(result.fonts).toHaveLength(1);
    expect(result.fonts[0]?.skipped).toBe(true);
    expect(result.fonts[0]?.skipReason).toBe("unmapped-glyphs");
    expect(result.afterBytes).toBeLessThanOrEqual(result.beforeBytes);
    // pdf.js recovers the unmapped 0x01 code as U+0001 in extraction
    // (its fallback differs from the walker's); the point is the text
    // survives and the font was left untouched.
    const texts = await extractPageTexts(result.outputs[0].bytes);
    expect(texts[0]?.startsWith("Hello")).toBe(true);
  });

  it("regression: a font-free, image-free PDF stays valid with empty font results", async () => {
    const file = makeSourceFile(await makeTwoPagePdf(), "text.pdf", 2);
    const result = await compressPdf(
      smartJob("recommended"),
      file,
      new StubCodec(0.5),
      undefined,
      async () => new StubSubsetter(),
    );

    expect(result.fonts).toEqual([]);
    expect(result.breakdownBefore.fontsBytes).toBe(0);
    expect(result.breakdownBefore.imagesBytes).toBe(0);
    expect(result.afterBytes).toBeLessThanOrEqual(result.beforeBytes);
    expect(await pageCount(result.outputs[0].bytes)).toBe(2);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual([
      "Page A-1",
      "Page A-2",
    ]);
  });

  it("Quick also subsets fonts and reports the breakdown", async () => {
    // 0.2.2: Quick subsets too, so a font-heavy file shrinks in Low.
    const bytes = await makeUsedFontPdf({ text: "Hello", fontFile: "many" });
    const file = makeSourceFile(bytes, "font.pdf", 1);
    const result = await compressPdf(
      {
        fileId: file.id,
        preset: "low",
        mode: "quick",
        jpegQuality: 0,
        downsampleDpi: 0,
      },
      file,
      undefined,
      undefined,
      async () => new StubSubsetter(),
    );

    expect(result.usedOriginal).toBe(false);
    expect(result.afterBytes).toBeLessThan(result.beforeBytes);
    expect(result.fonts).toHaveLength(1);
    expect(result.fonts[0]?.skipped).toBe(false);
    expect(result.breakdownBefore.fontsBytes).toBeGreaterThan(0);
    expect(result.breakdownAfter.totalBytes).toBe(result.afterBytes);
    expect(await pageCount(result.outputs[0].bytes)).toBe(1);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual(["Hello"]);
  });

  it("Quick subsets a CID font without corrupting its glyph IDs", async () => {
    // Regression (0.2.2): a CIDFontType2 with CIDToGIDMap /Identity
    // addresses glyphs by their original IDs. Subsetting must keep
    // them — the output font's cmap has to map every shown code point
    // to the same glyph ID as the input font's cmap, and the text must
    // still extract. (Extraction alone would pass even with the bug:
    // ToUnicode is untouched — the cmap check is the real assertion.)
    const bytes = await makeUsedFontPdf({
      text: "Hello",
      fontFile: "many",
      cid: true,
    });
    const file = makeSourceFile(bytes, "font.pdf", 1);
    const result = await compressPdf(
      {
        fileId: file.id,
        preset: "low",
        mode: "quick",
        jpegQuality: 0,
        downsampleDpi: 0,
      },
      file,
      undefined,
      undefined,
      async () => new RealSubsetter(),
    );

    expect(result.usedOriginal).toBe(false);
    expect(result.fonts).toHaveLength(1);
    expect(result.fonts[0]?.skipped).toBe(false);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual(["Hello"]);
    const before = await fontProgramCmap(bytes);
    const after = await fontProgramCmap(result.outputs[0].bytes);
    for (const ch of "Hello") {
      const cp = ch.codePointAt(0) ?? 0;
      expect(after.get(cp)).toBe(before.get(cp));
    }
  });
});
