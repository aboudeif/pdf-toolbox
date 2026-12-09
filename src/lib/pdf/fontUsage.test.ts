// @vitest-environment node
import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { makePdf, makeUsedFontPdf } from "../../test/fixtures/generate";
import { collectFontUsage } from "./fontUsage";

function codePointsOf(text: string): number[] {
  return [...text].map((ch) => ch.codePointAt(0) ?? 0).sort((a, b) => a - b);
}

describe("collectFontUsage", () => {
  it("reports the Unicode code points shown with an embedded font", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello" });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const usage = collectFontUsage(doc);

    expect(usage).toHaveLength(1);
    expect(usage[0]?.name).toBe("DejaVuSans");
    expect(usage[0]?.kind).toBe("FontFile2");
    expect([...(usage[0]?.codePoints ?? [])].sort((a, b) => a - b)).toEqual(
      codePointsOf("Helo"),
    );
    expect(usage[0]?.hasUnmappedCodes).toBe(false);
  });

  it("unions the usage of two font dicts sharing one program stream", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello", shared: true });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const usage = collectFontUsage(doc);

    // One entry: both dicts point at the same FontFile2 stream.
    expect(usage).toHaveLength(1);
    expect([...(usage[0]?.codePoints ?? [])].sort((a, b) => a - b)).toEqual(
      codePointsOf("Helo"),
    );
    expect(usage[0]?.hasUnmappedCodes).toBe(false);
  });

  it("flags a font that shows a code with no Unicode mapping", async () => {
    const bytes = await makeUsedFontPdf({ text: "Hello", extraCodes: [0x01] });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const usage = collectFontUsage(doc);

    expect(usage).toHaveLength(1);
    expect(usage[0]?.hasUnmappedCodes).toBe(true);
    // The mapped codes are still reported alongside the flag.
    expect([...(usage[0]?.codePoints ?? [])].sort((a, b) => a - b)).toEqual(
      codePointsOf("Helo"),
    );
  });

  it("records the shown glyph IDs for an Identity-CID font", async () => {
    // In a CID font the shown 2-byte codes ARE glyph IDs (tiny.ttf:
    // space 1, H 2, e 3, l 4, o 5). The walker must report them
    // alongside the Unicode code points, so the subsetter can keep
    // them at their original IDs — including ligatures, which no
    // single Unicode code point reaches.
    const bytes = await makeUsedFontPdf({ text: "Hello", cid: true });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const usage = collectFontUsage(doc);

    expect(usage).toHaveLength(1);
    expect(usage[0]?.name).toBe("DejaVuSans");
    expect(usage[0]?.kind).toBe("FontFile2");
    expect([...(usage[0]?.codePoints ?? [])].sort((a, b) => a - b)).toEqual(
      codePointsOf("Helo"),
    );
    expect([...(usage[0]?.glyphIds ?? [])].sort((a, b) => a - b)).toEqual([
      2, 3, 4, 5,
    ]);
    expect(usage[0]?.hasUnmappedCodes).toBe(false);
    expect(usage[0]?.hasUnsafeCidMap).toBe(false);
  });

  it("reports nothing for a font that is registered but never used", async () => {
    const bytes = await makeUsedFontPdf({ unused: true });
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(collectFontUsage(doc)).toHaveLength(0);
  });

  it("reports nothing for a text-only PDF with standard fonts", async () => {
    const bytes = await makePdf([{ text: "Page A-1" }]);
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(collectFontUsage(doc)).toHaveLength(0);
  });
});
