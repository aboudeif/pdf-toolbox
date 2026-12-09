// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { readCmapCodePointToGlyphId } from "../../test/fixtures/cmap";
import { readManyGlyphsTtf, readTinyTtf } from "../../test/fixtures/generate";
import { hasColorTables, subsetFontBytes } from "./subsetCore";

function readWasmBytes(): ArrayBuffer {
  const bytes = readFileSync(
    new URL(
      "../../../node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm",
      import.meta.url,
    ),
  );
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  return buffer;
}

function codePointsOf(text: string): number[] {
  return [...text].map((ch) => ch.codePointAt(0) ?? 0);
}

describe("subsetFontBytes (real harfbuzz wasm)", () => {
  it("subsets a TTF to the kept code points and stays a valid TTF", async () => {
    const wasmBytes = readWasmBytes();
    const ttf = readTinyTtf();
    const subset = await subsetFontBytes(
      ttf,
      codePointsOf("Hello "),
      wasmBytes,
    );
    expect(subset.length).toBeGreaterThan(0);
    expect(subset.length).toBeLessThan(ttf.length);
    // sfnt magic for a TrueType (glyf) font: 0x00010000.
    expect(subset[0]).toBe(0x00);
    expect(subset[1]).toBe(0x01);
    expect(subset[2]).toBe(0x00);
    expect(subset[3]).toBe(0x00);
  });

  it("keeps original glyph IDs when the shown glyph IDs are given (CID fonts)", async () => {
    // Regression: a CIDFontType2 with CIDToGIDMap /Identity addresses
    // glyphs by their original IDs, so renumbering breaks rendering
    // (every shown code points at the wrong glyph or .notdef). With
    // the glyph set, the subset must map each kept code point to the
    // same glyph ID as the original font.
    const wasmBytes = readWasmBytes();
    const ttf = readManyGlyphsTtf();
    const before = readCmapCodePointToGlyphId(ttf);
    const kept = codePointsOf("Hello");
    const glyphIds = kept.map((cp) => before.get(cp) ?? 0);
    const subset = await subsetFontBytes(ttf, kept, wasmBytes, glyphIds);
    expect(subset.length).toBeGreaterThan(0);
    expect(subset.length).toBeLessThan(ttf.length);
    const after = readCmapCodePointToGlyphId(subset);
    for (const cp of kept) {
      expect(after.get(cp)).toBe(before.get(cp));
    }
  });

  it("throws on bytes that are not a font", async () => {
    const wasmBytes = readWasmBytes();
    await expect(
      subsetFontBytes(new Uint8Array([1, 2, 3, 4]), [0x48], wasmBytes),
    ).rejects.toThrow();
  });
});

describe("hasColorTables", () => {
  it("returns false for the tiny TTF (no colour tables)", () => {
    expect(hasColorTables(readTinyTtf())).toBe(false);
  });

  it("detects a COLR table entry in a synthetic sfnt header", () => {
    // Minimal sfnt directory: 1 table, tag COLR.
    const bytes = new Uint8Array(12 + 16);
    bytes[0] = 0x00;
    bytes[1] = 0x01;
    bytes[2] = 0x00;
    bytes[3] = 0x00;
    bytes[4] = 0x00;
    bytes[5] = 0x01;
    bytes.set([0x43, 0x4f, 0x4c, 0x52], 12); // "COLR"
    expect(hasColorTables(bytes)).toBe(true);
    bytes.set([0x63, 0x6d, 0x61, 0x70], 12); // "cmap"
    expect(hasColorTables(bytes)).toBe(false);
  });

  it("returns false for truncated input", () => {
    expect(hasColorTables(new Uint8Array([0x00, 0x01]))).toBe(false);
  });
});
