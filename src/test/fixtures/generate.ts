/**
 * Deterministic fixture generator (tests only).
 *
 * Builds small PDFs with @cantoo/pdf-lib and fixed literal text/page
 * counts, pinned to 2026-01-01T00:00:00Z so output is stable. Tests assert
 * against the fixed text and page counts independently — fixtures are
 * never generated from the code under test.
 */

import { readFileSync } from "node:fs";

import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
  degrees,
  rgb,
} from "@cantoo/pdf-lib";

/** Tiny valid TTF (DejaVuSans subsetted to the glyphs in "Hello "). */
export function readTinyTtf(): Uint8Array {
  return readFixtureTtf("tiny.ttf");
}

/**
 * DejaVuSans subsetted to printable ASCII (11,504 bytes) — a font with
 * many more glyphs than the shown text uses, so real subsetting saves
 * real bytes (the "Hello "-only `tiny.ttf` is already minimal and
 * subsetting it saves ~nothing).
 */
export function readManyGlyphsTtf(): Uint8Array {
  return readFixtureTtf("tiny-many.ttf");
}

function readFixtureTtf(fileName: string): Uint8Array {
  return new Uint8Array(
    readFileSync(new URL(`./${fileName}`, import.meta.url)),
  );
}

export const FIXTURE_DATE = new Date("2026-01-01T00:00:00Z");

export interface FixturePageSpec {
  /** Literal text drawn on the page, e.g. "Page A-1". */
  text: string;
  width?: number;
  height?: number;
  rotate?: 0 | 90 | 180 | 270;
}

export interface MakePdfOptions {
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
}

export async function makePdf(
  pages: FixturePageSpec[],
  opts: MakePdfOptions = {},
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setCreationDate(FIXTURE_DATE);
  doc.setModificationDate(FIXTURE_DATE);
  if (opts.title !== undefined) doc.setTitle(opts.title);
  if (opts.author !== undefined) doc.setAuthor(opts.author);
  if (opts.creator !== undefined) doc.setCreator(opts.creator);
  if (opts.producer !== undefined) doc.setProducer(opts.producer);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const spec of pages) {
    const page = doc.addPage([spec.width ?? 612, spec.height ?? 792]);
    if (spec.rotate) page.setRotation(degrees(spec.rotate));
    page.drawText(spec.text, {
      x: 50,
      y: 700,
      size: 24,
      font,
      color: rgb(0, 0, 0),
    });
  }
  return doc.save({ useObjectStreams: true });
}

/** Two pages with the known texts "Page A-1" and "Page A-2". */
export function makeTwoPagePdf(): Promise<Uint8Array> {
  return makePdf([{ text: "Page A-1" }, { text: "Page A-2" }]);
}

/** One page with the known text "Page B-1". */
export function makeOnePagePdf(): Promise<Uint8Array> {
  return makePdf([{ text: "Page B-1" }]);
}

/** Five pages, "Page C-1" … "Page C-5", for split tests. */
export function makeFivePagePdf(): Promise<Uint8Array> {
  return makePdf([
    { text: "Page C-1" },
    { text: "Page C-2" },
    { text: "Page C-3" },
    { text: "Page C-4" },
    { text: "Page C-5" },
  ]);
}

export interface UsedFontPdfOptions {
  /**
   * Text shown with the embedded font. Must only use glyphs the tiny
   * fixture font has ("Hello " + ASCII); defaults to "Hello".
   */
  text?: string;
  /**
   * Extra raw byte codes shown with the font in a second string, e.g.
   * `[0x01]` for a code with no Unicode mapping (unmapped-glyph test).
   */
  extraCodes?: number[];
  /** Register the font dict but never select it (unused-font test). */
  unused?: boolean;
  /**
   * Register the same font program under a second font dict (/F3) and
   * show the second half of the text with it (shared-stream test).
   */
  shared?: boolean;
  /**
   * Which fixture font program to embed: the default "Hello "-only
   * `tiny.ttf`, or the printable-ASCII `tiny-many.ttf` (use the latter
   * when the test needs real subsetting to save real bytes).
   */
  fontFile?: "tiny" | "many";
  /** Store the font program FlateDecode-compressed (as real PDFs do). */
  flate?: boolean;
  /**
   * Build a Type0 / CIDFontType2 font instead of a TrueType one: the
   * same program behind a Type0 dict (`Encoding /Identity-H`,
   * `CIDToGIDMap /Identity`) with 2-byte codes in the content stream,
   * exactly like the fonts Word embeds. The shown text must only use
   * characters the chosen fixture font has (see `FIXTURE_GLYPH_IDS`
   * for their glyph IDs). `shared` and `extraCodes` are ignored in
   * CID mode.
   */
  cid?: boolean;
}

function toUnicodeCmap(codes: Map<number, number>): string {
  const pairs = [...codes.entries()]
    .map(
      ([code, cp]) =>
        `<${code.toString(16).padStart(2, "0").toUpperCase()}> <${cp
          .toString(16)
          .padStart(4, "0")
          .toUpperCase()}>`,
    )
    .join("\n");
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<00> <FF>
endcodespacerange
${codes.size} beginbfchar
${pairs}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end
`;
}

/**
 * Glyph IDs of the fixture programs, from each font's cmap: the only
 * characters the CID fixture can show, because in a CID font the shown
 * codes ARE glyph IDs. (DejaVuSans subsetted to "Hello " for `tiny`,
 * to printable ASCII for `many`.)
 */
const FIXTURE_GLYPH_IDS: Record<"tiny" | "many", Record<string, number>> = {
  tiny: { " ": 1, H: 2, e: 3, l: 4, o: 5 },
  many: { " ": 1, H: 30, e: 55, l: 62, o: 65 },
};

function toUnicodeCmap2Byte(codes: Map<number, number>): string {
  const pairs = [...codes.entries()]
    .map(
      ([code, cp]) =>
        `<${code.toString(16).padStart(4, "0").toUpperCase()}> <${cp
          .toString(16)
          .padStart(4, "0")
          .toUpperCase()}>`,
    )
    .join("\n");
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${codes.size} beginbfchar
${pairs}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end
`;
}

/**
 * A PDF whose embedded font program is genuinely *used*: the page's
 * content stream selects the font (`Tf`) and shows text with it (`Tj`),
 * with a ToUnicode CMap mapping the shown codes back to Unicode.
 * Built with the low-level API (like the breakdown test's embedded-font
 * fixture) because pdf-lib's `embedFont` refuses custom fonts without
 * a fontkit instance, which the repo does not depend on.
 */
export async function makeUsedFontPdf(
  opts: UsedFontPdfOptions = {},
): Promise<Uint8Array> {
  const text = opts.text ?? "Hello";
  const doc = await PDFDocument.create();
  doc.setCreationDate(FIXTURE_DATE);
  doc.setModificationDate(FIXTURE_DATE);
  const context = doc.context;
  const glyphIdMap =
    FIXTURE_GLYPH_IDS[opts.fontFile === "many" ? "many" : "tiny"];
  if (opts.cid) {
    for (const ch of text) {
      if (!(ch in glyphIdMap)) {
        throw new Error(
          `CID fixture cannot show ${JSON.stringify(ch)}: not in the fixture font`,
        );
      }
    }
  }
  const ttf = opts.fontFile === "many" ? readManyGlyphsTtf() : readTinyTtf();

  const fontStreamRef = context.register(
    opts.flate
      ? context.flateStream(ttf, {
          Length1: PDFNumber.of(ttf.byteLength),
        })
      : context.stream(ttf, { Length1: PDFNumber.of(ttf.byteLength) }),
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

  // ToUnicode for the shown codes (plus the extra codes, mapped to
  // themselves when they are printable ASCII, so only truly unmapped
  // codes stay unmapped). In CID mode the codes are 2-byte glyph IDs.
  const codes = new Map<number, number>();
  if (opts.cid) {
    for (const ch of text) {
      const gid = glyphIdMap[ch] ?? 0;
      codes.set(gid, ch.codePointAt(0) ?? 0);
    }
  } else {
    for (const ch of text)
      codes.set(ch.codePointAt(0) ?? 0, ch.codePointAt(0) ?? 0);
    for (const code of opts.extraCodes ?? []) {
      if (code >= 0x20 && code <= 0x7e) codes.set(code, code);
    }
  }
  const cmapRef = context.register(
    context.stream(
      new TextEncoder().encode(
        opts.cid ? toUnicodeCmap2Byte(codes) : toUnicodeCmap(codes),
      ),
    ),
  );

  const makeFontDict = (): ReturnType<typeof context.register> => {
    if (opts.cid) {
      // CIDFontType2 descendant: same descriptor/program, Identity map.
      const descendant = PDFDict.withContext(context);
      descendant.set(PDFName.of("Type"), PDFName.of("Font"));
      descendant.set(PDFName.of("Subtype"), PDFName.of("CIDFontType2"));
      descendant.set(PDFName.of("BaseFont"), PDFName.of("DejaVuSans"));
      const systemInfo = PDFDict.withContext(context);
      systemInfo.set(PDFName.of("Registry"), PDFString.of("Adobe"));
      systemInfo.set(PDFName.of("Ordering"), PDFString.of("Identity"));
      systemInfo.set(PDFName.of("Supplement"), PDFNumber.of(0));
      descendant.set(PDFName.of("CIDSystemInfo"), systemInfo);
      descendant.set(PDFName.of("DW"), PDFNumber.of(1000));
      descendant.set(PDFName.of("FontDescriptor"), descriptorRef);
      descendant.set(PDFName.of("CIDToGIDMap"), PDFName.of("Identity"));
      const descendantRef = context.register(descendant);
      // Type0 parent: Identity-H, 2-byte codes.
      const fontDict = PDFDict.withContext(context);
      fontDict.set(PDFName.of("Type"), PDFName.of("Font"));
      fontDict.set(PDFName.of("Subtype"), PDFName.of("Type0"));
      fontDict.set(PDFName.of("BaseFont"), PDFName.of("DejaVuSans"));
      fontDict.set(PDFName.of("Encoding"), PDFName.of("Identity-H"));
      const descendants = context.obj([descendantRef]);
      fontDict.set(PDFName.of("DescendantFonts"), descendants);
      fontDict.set(PDFName.of("ToUnicode"), cmapRef);
      return context.register(fontDict);
    }
    const fontDict = PDFDict.withContext(context);
    fontDict.set(PDFName.of("Type"), PDFName.of("Font"));
    fontDict.set(PDFName.of("Subtype"), PDFName.of("TrueType"));
    fontDict.set(PDFName.of("BaseFont"), PDFName.of("DejaVuSans"));
    fontDict.set(PDFName.of("FontDescriptor"), descriptorRef);
    fontDict.set(PDFName.of("ToUnicode"), cmapRef);
    return context.register(fontDict);
  };
  const fontDictRef = makeFontDict();
  const fontDictRef2 = opts.shared ? makeFontDict() : undefined;

  const page = doc.addPage([612, 792]);
  const resources = page.node.Resources();
  // A fresh page has no /Font dictionary until something draws text with
  // a font — create it when missing (a plain lookup would silently
  // no-op the registration below).
  let fonts = resources?.lookupMaybe(PDFName.of("Font"), PDFDict);
  if (!fonts && resources) {
    fonts = PDFDict.withContext(context);
    resources.set(PDFName.of("Font"), fonts);
  }
  fonts?.set(PDFName.of("F2"), fontDictRef);
  if (fontDictRef2) fonts?.set(PDFName.of("F3"), fontDictRef2);

  if (!opts.unused) {
    const escape = (s: string): string =>
      s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    let content = "";
    if (opts.cid) {
      const hex = [...text]
        .map((ch) => (glyphIdMap[ch] ?? 0).toString(16).padStart(4, "0"))
        .join("");
      content = `BT /F2 24 Tf <${hex}> Tj ET\n`;
    } else if (opts.shared && fontDictRef2) {
      const half = Math.ceil(text.length / 2);
      content =
        `BT /F2 24 Tf (${escape(text.slice(0, half))}) Tj ET\n` +
        `BT /F3 24 Tf (${escape(text.slice(half))}) Tj ET\n`;
    } else {
      content = `BT /F2 24 Tf (${escape(text)}) Tj ET\n`;
    }
    if (opts.extraCodes && opts.extraCodes.length > 0) {
      const hex = opts.extraCodes
        .map((c) => c.toString(16).padStart(2, "0"))
        .join("");
      content += `BT /F2 24 Tf <${hex}> Tj ET\n`;
    }
    const contentRef = context.register(
      context.stream(new TextEncoder().encode(content)),
    );
    page.node.addContentStream(contentRef);
  }
  return doc.save();
}
