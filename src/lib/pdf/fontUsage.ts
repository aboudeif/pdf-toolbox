/**
 * Which Unicode code points each embedded font program is actually used
 * for — the input font subsetting needs.
 *
 * Approach (prototype report, `fontmap-proto`): walk each page's content
 * streams with pdf-lib's own `parseContentStream` plus the vendored
 * `FontDecoder` (ToUnicode / simple-encoding / ASCII fallback), tracking
 * `Tf` / `Tj` / `TJ` / `'` / `"` and recursing into Form XObjects via
 * `Do`. Each font resource name resolves through `Resources → /Font →
 * font dict → (Type0: DescendantFonts[0]) → FontDescriptor →
 * FontFile / FontFile2 / FontFile3` stream — all via public dict
 * lookups, never by guessing from font names.
 *
 * Why not pdf.js `getTextContent()`: its `fontName` (`g_d0_fN`) encodes
 * load order, not identity; distinct descriptors can alias to one name;
 * and whitespace-only runs under simple fonts produce no text items at
 * all, so a font used only for spaces would look unused. The walk here
 * sees every shown string.
 *
 * Usage is unioned per FontFile stream object (the subsetting unit): two
 * font dicts can share one program stream, as Word's Segoe UI Emoji
 * descriptors do. A font whose used set contains a raw code that maps
 * to no Unicode is flagged `hasUnmappedCodes` — subsetting it would
 * silently drop that glyph, so the subsetter must leave it alone.
 *
 * CID fonts (0.2.2): for an Identity-CID font the shown codes ARE glyph
 * IDs, so they are also recorded in `glyphIds` — the subsetter keeps
 * them at their original IDs (renumbering would break rendering, and
 * ligatures such as "fi" are reachable from no Unicode code point).
 * A Type0 font whose CID map is not the identity is flagged
 * `hasUnsafeCidMap` instead: subsetting it would silently remap its
 * glyphs, so the subsetter must leave it alone.
 */

import {
  decodePDFRawStream,
  parseContentStream,
  PDFArray,
  PDFContentStream,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFStream,
} from "@cantoo/pdf-lib";

import type { FontFileKind } from "./breakdown";
import {
  FontDecoder,
  isStringOperand,
  type StringOperand,
} from "./fontDecoder";

type ContentStreamOp = ReturnType<typeof parseContentStream>[number];
type ContentStreamArg = ContentStreamOp["args"][number];

export interface FontUsage {
  /** Stream object identity, e.g. `"150 0 R"` — the subsetting unit. */
  streamRef: string;
  /** The embedded font program stream (FontFile / FontFile2 / FontFile3). */
  stream: PDFStream;
  kind: FontFileKind;
  /** BaseFont with any subset prefix stripped (first dict found). */
  name: string;
  /** Unicode code points actually shown with this font program. */
  codePoints: Set<number>;
  /**
   * Glyph IDs actually shown, for Identity-CID fonts only (there the
   * shown codes ARE glyph IDs). Empty for every other font. The
   * subsetter keeps these at their original IDs.
   */
  glyphIds: Set<number>;
  /** True when some used raw code maps to no Unicode at all. */
  hasUnmappedCodes: boolean;
  /**
   * True for a Type0 font whose CID→GID map is not the identity:
   * subsetting it would silently remap its glyphs, so the subsetter
   * must leave it alone.
   */
  hasUnsafeCidMap: boolean;
}

interface FontDictInfo {
  dictRef: string;
  decoder: FontDecoder;
  fontFile: { kind: FontFileKind; ref: string; stream: PDFStream } | undefined;
  /** True for a Type0 font whose CID→GID map is not the identity. */
  hasUnsafeCidMap: boolean;
}

const FONT_FILE_KEYS: FontFileKind[] = ["FontFile", "FontFile2", "FontFile3"];

function refKey(value: unknown, fallback: string): string {
  if (value instanceof PDFRef) {
    return `${value.objectNumber} ${value.generationNumber} R`;
  }
  return fallback;
}

function decodeStreamBytes(stream: PDFStream): Uint8Array {
  if (stream instanceof PDFRawStream) {
    return decodePDFRawStream(stream).decode();
  }
  if (stream instanceof PDFContentStream) {
    return stream.getUnencodedContents();
  }
  return stream.getContents();
}

function nameOf(value: unknown): string | undefined {
  return value instanceof PDFName ? value.decodeText() : undefined;
}

function isNameOperand(
  value: ContentStreamArg,
): value is { type: "name"; value: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "name" &&
    typeof (value as { value?: unknown }).value === "string"
  );
}

/** Describe one font dict: its decoder and its embedded program, if any. */
function describeFontDict(fontDict: PDFDict, dictRef: string): FontDictInfo {
  const subtype = nameOf(fontDict.lookup(PDFName.of("Subtype")));
  let effectiveDict = fontDict;
  if (subtype === "Type0") {
    const descendants = fontDict.lookupMaybe(
      PDFName.of("DescendantFonts"),
      PDFArray,
    );
    const first = descendants?.lookup(0);
    if (first instanceof PDFDict) effectiveDict = first;
  }
  const descriptor = effectiveDict.lookupMaybe(
    PDFName.of("FontDescriptor"),
    PDFDict,
  );
  let fontFile: FontDictInfo["fontFile"];
  if (descriptor) {
    for (const kind of FONT_FILE_KEYS) {
      const stream = descriptor.lookupMaybe(PDFName.of(kind), PDFStream);
      if (stream) {
        fontFile = {
          kind,
          ref: refKey(descriptor.get(PDFName.of(kind)), `direct:${kind}`),
          stream,
        };
        break;
      }
    }
  }
  const decoder = FontDecoder.forFontDict(fontDict);
  // A Type0 font is only safe to subset when its codes are glyph IDs
  // (identity map — see FontDecoder.isIdentityCid). Anything else maps
  // codes to glyphs through a table subsetting cannot preserve.
  const hasUnsafeCidMap = subtype === "Type0" && !decoder.isIdentityCid;
  return { dictRef, decoder, fontFile, hasUnsafeCidMap };
}

function lookupFont(
  doc: PDFDocument,
  resources: PDFDict,
  resName: string,
): FontDictInfo | undefined {
  const fontCat = resources.lookupMaybe(PDFName.of("Font"), PDFDict);
  if (!fontCat) return undefined;
  const raw = fontCat.get(PDFName.of(resName));
  if (!raw) return undefined;
  const dict = raw instanceof PDFRef ? doc.context.lookup(raw) : raw;
  if (!(dict instanceof PDFDict)) return undefined;
  return describeFontDict(dict, refKey(raw, `direct:${resName}`));
}

/**
 * Walk every page's content streams and report, per embedded font
 * program stream, the Unicode code points shown with it.
 */
export function collectFontUsage(doc: PDFDocument): FontUsage[] {
  const byStreamRef = new Map<string, FontUsage>();

  const note = (info: FontDictInfo, operand: StringOperand): void => {
    if (!info.fontFile) return;
    const decoder = info.decoder;
    const bytes = operand.bytes;
    let usage = byStreamRef.get(info.fontFile.ref);
    if (!usage) {
      usage = {
        streamRef: info.fontFile.ref,
        stream: info.fontFile.stream,
        kind: info.fontFile.kind,
        name: decoder.fontFamily,
        codePoints: new Set<number>(),
        glyphIds: new Set<number>(),
        hasUnmappedCodes: false,
        hasUnsafeCidMap: info.hasUnsafeCidMap,
      };
      byStreamRef.set(info.fontFile.ref, usage);
    }
    for (
      let i = 0;
      i + decoder.codeByteLength <= bytes.length;
      i += decoder.codeByteLength
    ) {
      let code = 0;
      for (let b = 0; b < decoder.codeByteLength; b++) {
        code = (code << 8) | bytes[i + b];
      }
      // For an Identity-CID font the raw code IS the glyph ID: record
      // it alongside the Unicode mapping (ligatures have no single
      // Unicode code point, so the code points alone would lose them).
      if (decoder.isIdentityCid) usage.glyphIds.add(code);
      const mapped = decoder.decodeCode(code);
      if (mapped === undefined) {
        usage.hasUnmappedCodes = true;
      } else {
        for (const ch of mapped) usage.codePoints.add(ch.codePointAt(0) ?? 0);
      }
    }
  };

  const walkOps = (
    ops: ContentStreamOp[],
    resources: PDFDict,
    visitedForms: Set<string>,
  ): void => {
    let current: FontDictInfo | undefined;
    const decoderCache = new Map<string, FontDictInfo | undefined>();
    const stack: (FontDictInfo | undefined)[] = [];
    const resolve = (resName: string): FontDictInfo | undefined => {
      if (decoderCache.has(resName)) return decoderCache.get(resName);
      const found = lookupFont(doc, resources, resName);
      decoderCache.set(resName, found);
      return found;
    };
    const showString = (operand: ContentStreamArg): void => {
      if (current && isStringOperand(operand)) note(current, operand);
    };

    for (const op of ops) {
      switch (op.name) {
        case "q":
          stack.push(current);
          break;
        case "Q":
          current = stack.pop() ?? undefined;
          break;
        case "Tf": {
          const arg = op.args[0];
          if (arg && isNameOperand(arg)) current = resolve(arg.value);
          break;
        }
        case "Tj":
        case "'":
          showString(op.args[0]);
          break;
        case '"':
          showString(op.args[2]);
          break;
        case "TJ": {
          const arr = op.args[0];
          if (Array.isArray(arr)) {
            for (const item of arr) showString(item);
          }
          break;
        }
        case "Do": {
          const arg = op.args[0];
          if (!arg || !isNameOperand(arg)) break;
          const xobjects = resources.lookupMaybe(
            PDFName.of("XObject"),
            PDFDict,
          );
          if (!xobjects) break;
          const xoRaw = xobjects.get(PDFName.of(arg.value));
          if (!xoRaw) break;
          const xo =
            xoRaw instanceof PDFRef ? doc.context.lookup(xoRaw) : xoRaw;
          if (!(xo instanceof PDFStream)) break;
          if (xo.dict.lookup(PDFName.of("Subtype")) !== PDFName.of("Form")) {
            break;
          }
          const key = refKey(xoRaw, `direct:${arg.value}`);
          if (visitedForms.has(key)) break;
          visitedForms.add(key);
          const formResources =
            xo.dict.lookupMaybe(PDFName.of("Resources"), PDFDict) ?? resources;
          walkOps(
            parseContentStream(decodeStreamBytes(xo)),
            formResources,
            visitedForms,
          );
          break;
        }
        default:
          break;
      }
    }
  };

  for (const page of doc.getPages()) {
    const leaf = page.node;
    // Deliberately NOT leaf.normalize(): normalize() mutates the page
    // (copies inheritable entries into the leaf, wraps Contents in an
    // array), which bloats the file this very compress is about to save
    // — enough to wipe out a small re-save gain. Contents() returns the
    // raw stream-or-array, Resources() already resolves inheritance.
    const contents = leaf.Contents();
    const resources = leaf.Resources();
    if (!contents || !resources) continue;
    const streams: PDFStream[] =
      contents instanceof PDFArray
        ? Array.from({ length: contents.size() }, (_, idx) =>
            contents.lookup(idx, PDFStream),
          ).filter((s): s is PDFStream => s !== undefined)
        : contents instanceof PDFStream
          ? [contents]
          : [];
    const parts: Uint8Array[] = streams.map((stream) =>
      decodeStreamBytes(stream),
    );
    if (parts.length === 0) continue;
    const all = new Uint8Array(
      parts.reduce((sum, part) => sum + part.length, 0),
    );
    let offset = 0;
    for (const part of parts) {
      all.set(part, offset);
      offset += part.length;
    }
    walkOps(parseContentStream(all), resources, new Set<string>());
  }

  return [...byStreamRef.values()].sort((a, b) => a.name.localeCompare(b.name));
}
