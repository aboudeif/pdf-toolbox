// @vitest-environment node
import {
  decodePDFRawStream,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFStream,
} from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { makeUsedFontPdf, readTinyTtf } from "../../test/fixtures/generate";
import { subsetFontsInDocument, type FontSubsetter } from "./fontSubset";

/** Stub subsetter: returns a prefix of the input, or throws / grows. */
class StubSubsetter implements FontSubsetter {
  private readonly behaviour: "half" | "throw" | "grow";
  /** Glyph IDs the last call received (CID fonts only). */
  seenGlyphIds: number[] | undefined;

  constructor(behaviour: "half" | "throw" | "grow") {
    this.behaviour = behaviour;
  }

  async subset(
    fontBytes: Uint8Array,
    _codePoints: Iterable<number>,
    glyphIds?: Iterable<number>,
  ): Promise<Uint8Array> {
    this.seenGlyphIds = glyphIds ? [...glyphIds] : undefined;
    if (this.behaviour === "throw") throw new Error("wasm exploded");
    if (this.behaviour === "grow") {
      const out = new Uint8Array(fontBytes.length + 10);
      out.set(fontBytes);
      return out;
    }
    return fontBytes.slice(0, Math.max(1, Math.floor(fontBytes.length / 2)));
  }
}

async function fontStreamAfter(
  doc: PDFDocument,
): Promise<{ rawLength: number; length1: number | undefined }> {
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    const descriptor = obj.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
    if (!descriptor) continue;
    const stream = descriptor.lookupMaybe(PDFName.of("FontFile2"), PDFStream);
    if (!stream) continue;
    const length1 = stream.dict.lookup(PDFName.of("Length1"));
    return {
      rawLength: stream.getContents().length,
      length1: length1 instanceof PDFNumber ? length1.asNumber() : undefined,
    };
  }
  throw new Error("no FontFile2 stream found");
}

describe("subsetFontsInDocument", () => {
  it("replaces a used font program with its subset and updates Length1", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello" });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const before = await fontStreamAfter(doc);
    const ttfLength = readTinyTtf().length;

    const results = await subsetFontsInDocument(
      doc,
      async () => new StubSubsetter("half"),
    );

    expect(results).toHaveLength(1);
    expect(results[0]?.name).toBe("DejaVuSans");
    expect(results[0]?.skipped).toBe(false);
    expect(results[0]?.beforeBytes).toBe(before.rawLength);
    expect(results[0]?.afterBytes).toBeLessThan(before.rawLength);
    const after = await fontStreamAfter(doc);
    expect(after.rawLength).toBe(results[0]?.afterBytes);
    // The stub halves the decoded program; Length1 tracks the subset.
    expect(after.length1).toBe(Math.floor(ttfLength / 2));
    // The document still parses and still has its page.
    const saved = await doc.save();
    const reloaded = await PDFDocument.load(saved, { updateMetadata: false });
    expect(reloaded.getPageCount()).toBe(1);
  });

  it("leaves a font with unmapped glyph codes untouched", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello", extraCodes: [0x01] });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const before = await fontStreamAfter(doc);

    const results = await subsetFontsInDocument(
      doc,
      async () => new StubSubsetter("half"),
    );

    expect(results).toHaveLength(1);
    expect(results[0]?.skipped).toBe(true);
    expect(results[0]?.skipReason).toBe("unmapped-glyphs");
    expect(results[0]?.afterBytes).toBe(before.rawLength);
    const after = await fontStreamAfter(doc);
    expect(after.rawLength).toBe(before.rawLength);
  });

  it("returns no results when no font is used", async () => {
    const bytes = await makeUsedFontPdf({ unused: true });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const results = await subsetFontsInDocument(
      doc,
      async () => new StubSubsetter("half"),
    );
    expect(results).toHaveLength(0);
  });

  it("keeps the original font when the subsetter throws", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello" });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const before = await fontStreamAfter(doc);

    const results = await subsetFontsInDocument(
      doc,
      async () => new StubSubsetter("throw"),
    );

    expect(results).toHaveLength(1);
    expect(results[0]?.skipped).toBe(true);
    expect(results[0]?.skipReason).toBe("subset-failed");
    const after = await fontStreamAfter(doc);
    expect(after.rawLength).toBe(before.rawLength);
  });

  it("keeps the original font when the subset is not smaller", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello" });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });

    const results = await subsetFontsInDocument(
      doc,
      async () => new StubSubsetter("grow"),
    );

    expect(results).toHaveLength(1);
    expect(results[0]?.skipped).toBe(true);
    expect(results[0]?.skipReason).toBe("no-unused-glyphs");
  });

  it("passes the shown glyph IDs to the subsetter for a CID font", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello", cid: true });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const stub = new StubSubsetter("half");

    const results = await subsetFontsInDocument(doc, async () => stub);

    // tiny.ttf glyph IDs for "Hello": H 2, e 3, l 4, o 5.
    expect([...(stub.seenGlyphIds ?? [])].sort((a, b) => a - b)).toEqual([
      2, 3, 4, 5,
    ]);
    expect(results).toHaveLength(1);
    expect(results[0]?.skipped).toBe(false);
  });

  it("keeps a FlateDecode font FlateDecode (re-compressed, not raw)", async () => {
    // Regression (0.2.2): the filter comparison missed the leading
    // slash (`"FlateDecode"` vs `"/FlateDecode"`), so the re-compress
    // branch never ran — subsets were stored raw and keep-if-smaller
    // compared a raw subset against a compressed original, skipping
    // fonts that would shrink when re-compressed.
    const bytes = await makeUsedFontPdf({ text: "Hello", flate: true });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const ttf = readTinyTtf();

    const results = await subsetFontsInDocument(
      doc,
      async () => new StubSubsetter("half"),
    );

    expect(results).toHaveLength(1);
    expect(results[0]?.skipped).toBe(false);
    // Still FlateDecode, and decoding it gives the stub subset.
    let stream: PDFStream | undefined;
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFDict)) continue;
      const descriptor = obj.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
      if (!descriptor) continue;
      stream = descriptor.lookupMaybe(PDFName.of("FontFile2"), PDFStream);
      if (stream) break;
    }
    expect(stream).toBeDefined();
    expect(stream?.dict.lookup(PDFName.of("Filter"))).toBe(
      PDFName.of("FlateDecode"),
    );
    const decoded =
      stream instanceof PDFRawStream
        ? decodePDFRawStream(stream).decode()
        : stream?.getContents();
    expect(decoded).toEqual(
      ttf.slice(0, Math.max(1, Math.floor(ttf.length / 2))),
    );
    // Re-compressed, so the stored form is smaller than the raw subset.
    expect(results[0]?.afterBytes).toBeLessThan(Math.floor(ttf.length / 2));
  });

  it("keeps every font when the subsetter cannot even load", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello" });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });

    const results = await subsetFontsInDocument(doc, async () => {
      throw new Error("fetch failed");
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.skipped).toBe(true);
    expect(results[0]?.skipReason).toBe("subset-failed");
  });
});
