// @vitest-environment node
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFStream,
} from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { makeUsedFontPdf, readTinyTtf } from "../../test/fixtures/generate";
import { subsetFontsInDocument, type FontSubsetter } from "./fontSubset";

/** Stub subsetter: returns a prefix of the input, or throws / grows. */
class StubSubsetter implements FontSubsetter {
  private readonly behaviour: "half" | "throw" | "grow";

  constructor(behaviour: "half" | "throw" | "grow") {
    this.behaviour = behaviour;
  }

  async subset(fontBytes: Uint8Array): Promise<Uint8Array> {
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
