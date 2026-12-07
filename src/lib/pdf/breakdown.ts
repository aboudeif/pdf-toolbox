/**
 * Per-file size breakdown: how much of a PDF's bytes are embedded fonts,
 * images, and everything else.
 *
 * This is the diagnostic behind the honest compress result: when a file
 * barely shrinks, the breakdown shows why (for example, a 3.8 MB file
 * whose bulk is one embedded font cannot be shrunk by re-encoding JPEGs).
 *
 * Font sizes come from the raw bytes of the FontFile / FontFile2 /
 * FontFile3 streams referenced by each font's FontDescriptor; image sizes
 * from the raw bytes of streams with `/Subtype /Image`. Everything else
 * (page content, xref table, metadata, …) is `otherBytes`, so the three
 * buckets always sum to `totalBytes`.
 */

import { PDFDict, PDFDocument, PDFName, PDFStream } from "@cantoo/pdf-lib";

import { loadPdfDocument, type LoadOptions } from "./load";

/** Which FontDescriptor entry a font's embedded program came from. */
export type FontFileKind = "FontFile" | "FontFile2" | "FontFile3";

export interface FontSizeEntry {
  /** BaseFont name with any 6-letter subset prefix (`ABCDEF+`) removed. */
  name: string;
  /** Raw bytes of the embedded font program stream. */
  streamBytes: number;
  fontFileKind: FontFileKind;
}

export interface PdfSizeBreakdown {
  /** `bytes.byteLength` — the size of the input file. */
  totalBytes: number;
  /** Sum of all embedded font program streams. */
  fontsBytes: number;
  /** Sum of all image XObject streams. */
  imagesBytes: number;
  /** `totalBytes - fontsBytes - imagesBytes`: pages, xref, metadata, … */
  otherBytes: number;
  /** One entry per embedded font program, largest first. */
  fonts: FontSizeEntry[];
  /** Number of image XObject streams. */
  imageCount: number;
}

const FONT_FILE_KEYS: FontFileKind[] = ["FontFile", "FontFile2", "FontFile3"];

/**
 * A subsetted font's BaseFont looks like `ABCDEF+DejaVuSans` (six
 * uppercase letters, a `+`, then the real name). The prefix is a random
 * tag, not part of the font's name, so strip it for display.
 */
function stripSubsetPrefix(baseFont: string): string {
  return baseFont.replace(/^[A-Z]{6}\+/, "");
}

/**
 * Break a PDF down by what its bytes are: embedded fonts, images, other.
 *
 * Loads through {@link loadPdfDocument}, so an encrypted file without a
 * (correct) password throws the project's typed {@link PdfError}
 * (`ENCRYPTED_NO_PASSWORD` / `WRONG_PASSWORD`), and an unparseable file
 * throws `CORRUPT_PDF` — exactly like every other engine entry point.
 */
export async function analyzePdfSize(
  bytes: Uint8Array,
  opts: LoadOptions = {},
): Promise<PdfSizeBreakdown> {
  const doc = await loadPdfDocument(bytes, opts);
  return analyzePdfSizeFromDoc(doc, bytes.byteLength);
}

/**
 * The same breakdown for a document that is already loaded (e.g. the
 * document Smart compress is working on), so the file is not parsed
 * twice. `totalBytes` is the size of the file the document came from.
 */
export function analyzePdfSizeFromDoc(
  doc: PDFDocument,
  totalBytes: number,
): PdfSizeBreakdown {
  const context = doc.context;

  // First pass: find every font program stream via the FontDescriptors
  // that reference it, and remember which font name / kind it belongs to.
  // Keyed by stream object so a program shared by two font dictionaries
  // is counted once, under the first name found.
  const fontStreams = new Map<PDFStream, FontSizeEntry>();
  for (const [, obj] of context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    const descriptor = obj.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
    if (!descriptor) continue;
    const baseFont = obj.lookupMaybe(PDFName.of("BaseFont"), PDFName);
    const name = baseFont
      ? stripSubsetPrefix(baseFont.decodeText())
      : "Unknown font";
    for (const kind of FONT_FILE_KEYS) {
      const stream = descriptor.lookupMaybe(PDFName.of(kind), PDFStream);
      if (stream && !fontStreams.has(stream)) {
        fontStreams.set(stream, { name, streamBytes: 0, fontFileKind: kind });
      }
    }
  }

  // Second pass: size every stream once — font programs, image XObjects,
  // and everything else (object/xref streams, content streams, …).
  let fontsBytes = 0;
  let imagesBytes = 0;
  let imageCount = 0;
  for (const [, obj] of context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFStream)) continue;
    const size = obj.getContentsSize();
    const fontEntry = fontStreams.get(obj);
    if (fontEntry) {
      fontEntry.streamBytes = size;
      fontsBytes += size;
      continue;
    }
    const subtype = obj.dict.lookupMaybe(PDFName.of("Subtype"), PDFName);
    // decodeText(), not asString(): a PDFName's asString() keeps the
    // leading slash ("/Image"), decodeText() returns the plain value.
    if (subtype?.decodeText() === "Image") {
      imagesBytes += size;
      imageCount += 1;
    }
  }

  const fonts = [...fontStreams.values()].sort(
    (a, b) => b.streamBytes - a.streamBytes,
  );
  return {
    totalBytes,
    fontsBytes,
    imagesBytes,
    // Defensive clamp: the buckets are disjoint by construction, but a
    // malformed file must never report a negative "other" bucket.
    otherBytes: Math.max(0, totalBytes - fontsBytes - imagesBytes),
    fonts,
    imageCount,
  };
}
