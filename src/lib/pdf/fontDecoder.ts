/**
 * FontDecoder — vendored from @cantoo/pdf-lib's extraction module
 * (`es/api/extraction/FontDecoder.js`, MIT-licensed fork of pdf-lib).
 *
 * It is vendored, not imported, because pdf-lib's public API does not
 * export `FontDecoder` (and its `exports` map blocks deep imports). The
 * code below is a faithful TypeScript port of the shipped implementation
 * with two deliberate changes, both marked `// Subsetting addition`:
 *
 * 1. `decodeCode(code)` exposes the per-code mapping, so the font-usage
 *    walker can tell a code that maps to nothing (an unmapped glyph —
 *    subsetting would silently drop it) from one that maps to text.
 *    `decode()` is rewritten on top of it with identical behaviour.
 * 2. `toUnicode`, `codeByteLength` and `simpleEncoding` are public
 *    fields (private in the upstream typings, plain properties at
 *    runtime) because the walker reads them for its per-code report.
 *
 * `arrayAsString` is re-implemented locally: it lives in pdf-lib's
 * internal utils, which are not exported either.
 */

import { Encodings } from "@cantoo/pdf-lib/standard-fonts";
import {
  decodePDFRawStream,
  parseToUnicode,
  PDFArray,
  PDFContentStream,
  PDFDict,
  PDFName,
  PDFRawStream,
  PDFStream,
} from "@cantoo/pdf-lib";

/**
 * Infer bytes-per-character-code from a ToUnicode CMap codespace range,
 * defaulting to 1 (or 2 if any mapping key needs two bytes). Vendored
 * from pdf-lib's `ToUnicode.js` (same reason as FontDecoder: the public
 * API exports `parseToUnicode` but not this helper).
 */
function inferCodeByteLength(
  cmapText: string,
  mapping: Map<number, string>,
): number {
  // NOTE (0.2.2): upstream spells this `begincodespacersange` (an extra
  // "s"), which never matches a real CMap — so the width always fell
  // back to the max-key heuristic below. That heuristic is wrong for a
  // 2-byte CMap whose keys are all < 256 (it reads 1-byte codes and
  // garbles the walk). The correct keyword is `begincodespacerange`.
  const spaceMatch =
    /begincodespacerange\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/i.exec(cmapText);
  if (spaceMatch) {
    return Math.ceil(spaceMatch[1].length / 2);
  }
  let maxKey = 0;
  for (const key of mapping.keys()) {
    if (key > maxKey) maxKey = key;
  }
  return maxKey > 0xff ? 2 : 1;
}

export type StringOperand =
  | { type: "hexString"; bytes: Uint8Array }
  | { type: "string"; bytes: Uint8Array };

function arrayAsString(array: Uint8Array): string {
  // Chunked: a single String.fromCharCode(...bytes) blows the stack on
  // large arrays (ToUnicode CMaps can be tens of kilobytes).
  let out = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < array.length; i += CHUNK) {
    out += String.fromCharCode(
      ...array.subarray(i, Math.min(array.length, i + CHUNK)),
    );
  }
  return out;
}

const winAnsiReverse = ((): Map<number, number> => {
  const map = new Map<number, number>();
  for (const cp of Encodings.WinAnsi.supportedCodePoints) {
    const { code } = Encodings.WinAnsi.encodeUnicodeCodePoint(cp);
    if (!map.has(code)) map.set(code, cp);
  }
  return map;
})();

function decodeStream(stream: PDFStream): Uint8Array {
  if (stream instanceof PDFRawStream) {
    return decodePDFRawStream(stream).decode();
  }
  if (stream instanceof PDFContentStream) {
    return stream.getUnencodedContents();
  }
  return stream.getContents();
}

function buildSimpleEncoding(font: PDFDict): Map<number, number> | undefined {
  const encoding = font.lookup(PDFName.of("Encoding"));
  if (encoding === PDFName.of("WinAnsiEncoding") || encoding === undefined) {
    // Standard 14 fonts often omit Encoding and imply WinAnsi
    const subtype = font.lookup(PDFName.of("Subtype"));
    if (
      encoding === PDFName.of("WinAnsiEncoding") ||
      subtype === PDFName.of("Type1") ||
      subtype === PDFName.of("TrueType") ||
      subtype === PDFName.of("MMType1")
    ) {
      return winAnsiReverse;
    }
  }
  if (encoding === PDFName.of("MacRomanEncoding")) {
    // Approximate with WinAnsi for v1 (close enough for common Latin)
    return winAnsiReverse;
  }
  return undefined;
}

function stripSubsetPrefix(name: string): string {
  const plus = name.indexOf("+");
  return plus >= 0 ? name.slice(plus + 1) : name;
}

export class FontDecoder {
  readonly fontFamily: string;
  readonly toUnicode?: Map<number, string>;
  readonly codeByteLength: number;
  readonly simpleEncoding?: Map<number, number>;
  /**
   * True for a CID font whose codes ARE glyph IDs: a Type0 font whose
   * descendant CIDFont's `CIDToGIDMap` is `/Identity` (or absent — the
   * spec default). The usage walker records the raw shown codes as
   * glyph IDs for such a font, so the subsetter can keep them at their
   * original IDs (see `subsetCore.ts`). False for every other font,
   * including a Type0 font with an explicit (non-identity) CIDToGIDMap
   * stream — subsetting that would silently remap its glyphs.
   */
  readonly isIdentityCid: boolean;

  constructor(
    fontFamily: string,
    toUnicode: Map<number, string> | undefined,
    codeByteLength: number,
    simpleEncoding: Map<number, number> | undefined,
    isIdentityCid: boolean,
  ) {
    this.fontFamily = fontFamily;
    this.toUnicode = toUnicode;
    this.codeByteLength = codeByteLength;
    this.simpleEncoding = simpleEncoding;
    this.isIdentityCid = isIdentityCid;
  }

  static forFontDict(font: PDFDict): FontDecoder {
    const toUnicodeObj = font.lookup(PDFName.of("ToUnicode"));
    let toUnicode: Map<number, string> | undefined;
    let codeByteLength = 1;
    let cmapText = "";
    if (toUnicodeObj instanceof PDFStream) {
      const bytes = decodeStream(toUnicodeObj);
      cmapText = arrayAsString(bytes);
      toUnicode = parseToUnicode(cmapText);
      codeByteLength = inferCodeByteLength(cmapText, toUnicode);
    } else {
      // Type0 Identity-H without parsed cmap still uses 2-byte codes typically
      const subtype = font.lookup(PDFName.of("Subtype"));
      const encoding = font.lookup(PDFName.of("Encoding"));
      if (
        subtype === PDFName.of("Type0") ||
        encoding === PDFName.of("Identity-H")
      ) {
        codeByteLength = 2;
      }
    }
    const simpleEncoding = buildSimpleEncoding(font);
    const baseFont = font.lookup(PDFName.of("BaseFont"));
    const rawName =
      baseFont instanceof PDFName ? baseFont.decodeText() : "Unknown";
    // Identity-CID check: Type0 + descendant CIDToGIDMap /Identity (or
    // absent, the spec default). The Encoding name does not matter here:
    // the raw codes are CIDs either way, and with an identity map they
    // are glyph IDs.
    let isIdentityCid = false;
    if (font.lookup(PDFName.of("Subtype")) === PDFName.of("Type0")) {
      const descendants = font.lookupMaybe(
        PDFName.of("DescendantFonts"),
        PDFArray,
      );
      const first = descendants?.lookup(0);
      if (first instanceof PDFDict) {
        const cidMap = first.lookup(PDFName.of("CIDToGIDMap"));
        isIdentityCid =
          cidMap === undefined || cidMap === PDFName.of("Identity");
      }
    }
    return new FontDecoder(
      stripSubsetPrefix(rawName),
      toUnicode,
      codeByteLength,
      simpleEncoding,
      isIdentityCid,
    );
  }

  /**
   * Map one raw character code to its Unicode string, or `undefined`
   * when nothing maps it. A multi-character result is a ligature
   * (one code → e.g. "ff"). // Subsetting addition.
   */
  decodeCode(code: number): string | undefined {
    if (this.toUnicode) {
      const mapped = this.toUnicode.get(code);
      if (mapped !== undefined) return mapped;
    }
    if (this.simpleEncoding) {
      const cp = this.simpleEncoding.get(code);
      if (cp !== undefined) return String.fromCodePoint(cp);
    }
    // ASCII fallback for single-byte codes
    if (this.codeByteLength === 1 && code >= 0x20 && code <= 0x7e) {
      return String.fromCharCode(code);
    }
    return undefined;
  }

  decode(operand: StringOperand): string {
    const bytes = operand.bytes;
    let out = "";
    for (
      let i = 0;
      i + this.codeByteLength <= bytes.length;
      i += this.codeByteLength
    ) {
      let code = 0;
      for (let b = 0; b < this.codeByteLength; b++) {
        code = (code << 8) | bytes[i + b];
      }
      // Subsetting addition: decode() is the per-code mapping, so an
      // unmapped code contributes nothing — exactly as upstream.
      out += this.decodeCode(code) ?? "";
    }
    return out;
  }
}

export const isStringOperand = (value: unknown): value is StringOperand =>
  !!value &&
  typeof value === "object" &&
  ((value as { type?: unknown }).type === "hexString" ||
    (value as { type?: unknown }).type === "string");
