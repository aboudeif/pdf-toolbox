/**
 * Compress — two honest modes (FR-C1, doc 03 §6).
 *
 * Quick (lossless): re-save with `useObjectStreams: true` plus metadata
 * stripping. Text, images and structure are fully preserved.
 *
 * Smart (lossy images + font subsetting): for each RGB JPEG (`DCTDecode`)
 * image stream, decode → downscale to the preset DPI → re-encode as JPEG
 * at the preset quality, replacing the stream contents only when the new
 * bytes are smaller. CMYK JPEGs, FlateDecode (PNG) images, JBIG2/JPEG2000
 * images and image masks (`/SMask`) are skipped and counted in
 * `skippedImages`. Then, for each embedded font program, keep only the
 * glyphs actually shown with it (see `fontSubset.ts`): a font that
 * cannot safely shrink is left untouched and reported with a reason.
 *
 * Neither mode ever emits a larger file: when the output is not smaller
 * than the input, the original bytes are returned with `usedOriginal: true`
 * (FR-C3, FR-C7 honesty rule). The result always carries a size
 * breakdown (fonts / images / other) and per-font subsetting results, so
 * a file that barely shrinks can say plainly why.
 */

import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
} from "@cantoo/pdf-lib";

import { analyzePdfSize, analyzePdfSizeFromDoc } from "./breakdown";
import { computeTargetSize, createImageCodec } from "./codec";
import type { ImageCodec } from "./codec";
import { subsetFontsInDocument, type FontSubsetter } from "./fontSubset";
import { collectFontUsage } from "./fontUsage";
import { loadPdfDocument } from "./load";
import { stripMetadata } from "./metadata";
import type {
  CompressJob,
  CompressPreset,
  CompressResult,
  FontSubsetResult,
  ProgressCallback,
  SourceFile,
} from "./types";

export interface CompressPresetSettings {
  mode: "quick" | "smart";
  jpegQuality: number;
  downsampleDpi: number;
}

/**
 * Final preset values (doc 02 §8 item 3 — tuned at implementation, recorded
 * here and in the stream report):
 * - Low → Quick (lossless re-save, no image work).
 * - Recommended → Smart, JPEG quality 0.85, downsample to 150 DPI.
 * - Extreme → Smart, JPEG quality 0.70, downsample to 72 DPI.
 */
export const COMPRESS_PRESETS: Record<CompressPreset, CompressPresetSettings> =
  {
    low: { mode: "quick", jpegQuality: 0, downsampleDpi: 0 },
    recommended: { mode: "smart", jpegQuality: 0.85, downsampleDpi: 150 },
    extreme: { mode: "smart", jpegQuality: 0.7, downsampleDpi: 72 },
  };

function filterNames(dict: PDFDict): string[] {
  const filter = dict.lookup(PDFName.of("Filter"));
  if (filter instanceof PDFName) return [filter.asString()];
  if (filter instanceof PDFArray) {
    return filter
      .asArray()
      .filter((entry): entry is PDFName => entry instanceof PDFName)
      .map((entry) => entry.asString());
  }
  return [];
}

function lookupNumber(dict: PDFDict, key: string): number | undefined {
  const value = dict.lookup(PDFName.of(key));
  return value instanceof PDFNumber ? value.asNumber() : undefined;
}

interface ImageCandidate {
  stream: PDFRawStream;
  width: number;
  height: number;
}

/**
 * Collect the image streams Smart compress may touch, and count the ones
 * it must skip. A stream is a candidate only when it is a plain,
 * single-filter DCTDecode (JPEG) image with 8 bits per component and no
 * image mask. Everything else is skipped, never silently corrupted.
 */
function collectImageStreams(doc: PDFDocument): {
  candidates: ImageCandidate[];
  skippedImages: number;
} {
  const candidates: ImageCandidate[] = [];
  let skippedImages = 0;
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const dict = object.dict;
    // Untyped lookup + instanceof: the typed lookup() overload throws when
    // the entry is missing or of another type.
    const subtype = dict.lookup(PDFName.of("Subtype"));
    if (!(subtype instanceof PDFName) || subtype.asString() !== "/Image")
      continue;
    const filters = filterNames(dict);
    if (filters.length !== 1 || filters[0] !== "/DCTDecode") {
      skippedImages++;
      continue;
    }
    const colorSpace = dict.lookup(PDFName.of("ColorSpace"));
    if (
      colorSpace instanceof PDFName &&
      colorSpace.asString() === "/DeviceCMYK"
    ) {
      skippedImages++;
      continue;
    }
    if (dict.lookup(PDFName.of("SMask")) !== undefined) {
      skippedImages++;
      continue;
    }
    const width = lookupNumber(dict, "Width");
    const height = lookupNumber(dict, "Height");
    const bits = lookupNumber(dict, "BitsPerComponent");
    if (width === undefined || height === undefined || bits !== 8) {
      skippedImages++;
      continue;
    }
    candidates.push({ stream: object, width, height });
  }
  return { candidates, skippedImages };
}

export async function compressPdf(
  job: CompressJob,
  file: SourceFile,
  codec?: ImageCodec,
  onProgress?: ProgressCallback,
  /**
   * Factory for the font subsetter, injected by tests. When omitted, the
   * browser subsetter is loaded lazily (dynamic import + wasm fetch)
   * only if a font is actually a subsetting candidate.
   */
  subsetterLoader?: () => Promise<FontSubsetter>,
): Promise<CompressResult> {
  const doc = await loadPdfDocument(new Uint8Array(file.bytes), {
    password: file.password,
  });
  const beforeBytes = file.size;
  const breakdownBefore = analyzePdfSizeFromDoc(doc, beforeBytes);
  const originalBytes = (): Uint8Array => new Uint8Array(file.bytes.slice(0));

  const finish = async (
    bytes: Uint8Array,
    extra: {
      skippedImages: number;
      imagesProcessed: number;
      usedOriginal: boolean;
      fonts: FontSubsetResult[];
    },
  ): Promise<CompressResult> => ({
    outputs: [
      {
        name: file.name.toLowerCase().endsWith(".pdf")
          ? file.name.replace(/\.pdf$/i, "-compressed.pdf")
          : `${file.name}-compressed.pdf`,
        bytes,
      },
    ],
    beforeBytes,
    afterBytes: bytes.length,
    breakdownBefore,
    breakdownAfter: await analyzePdfSize(bytes, {
      password: file.password,
    }),
    ...extra,
  });

  if (job.mode === "quick") {
    onProgress?.({ stage: "processing", done: 0, total: 1 });
    stripMetadata(doc);
    const bytes = await doc.save({ useObjectStreams: true });
    onProgress?.({ stage: "done", done: 1, total: 1 });
    if (bytes.length >= beforeBytes) {
      return finish(originalBytes(), {
        skippedImages: 0,
        imagesProcessed: 0,
        usedOriginal: true,
        fonts: [],
      });
    }
    return finish(bytes, {
      skippedImages: 0,
      imagesProcessed: 0,
      usedOriginal: false,
      fonts: [],
    });
  }

  // Smart mode: images first, then font subsetting.
  const imageCodec = codec ?? createImageCodec();
  const { candidates, skippedImages: initialSkipped } =
    collectImageStreams(doc);
  let skippedImages = initialSkipped;
  let imagesProcessed = 0;
  const pageCount = doc.getPageCount();
  const maxPageWidth =
    pageCount === 0
      ? 612
      : Math.max(...doc.getPages().map((page) => page.getWidth()));

  // The font pass is counted in the same progress bar: collect the
  // usage up front so the total is known before any work starts, and
  // hand the same usage to the subsetter (no second walk).
  const fontUsage = collectFontUsage(doc);
  const totalSteps = Math.max(candidates.length + fontUsage.length, 1);

  onProgress?.({ stage: "processing", done: 0, total: totalSteps });
  for (let i = 0; i < candidates.length; i++) {
    const { stream, width, height } = candidates[i];
    const target = computeTargetSize(
      width,
      height,
      job.downsampleDpi,
      maxPageWidth,
    );
    const original = stream.getContents();
    const reencoded = await imageCodec.reencode(
      original,
      target.width,
      target.height,
      job.jpegQuality,
    );
    if (reencoded === null || reencoded.length >= original.length) {
      skippedImages++;
    } else {
      stream.updateContents(reencoded);
      stream.dict.set(PDFName.of("Width"), PDFNumber.of(target.width));
      stream.dict.set(PDFName.of("Height"), PDFNumber.of(target.height));
      stream.dict.delete(PDFName.of("DecodeParms"));
      imagesProcessed++;
    }
    onProgress?.({
      stage: "processing",
      done: i + 1,
      total: totalSteps,
    });
  }

  const loadSubsetter =
    subsetterLoader ??
    ((): Promise<FontSubsetter> =>
      import("./subsetBrowser").then((m) => m.createBrowserSubsetter()));
  const fonts = await subsetFontsInDocument(
    doc,
    loadSubsetter,
    (doneFonts) => {
      onProgress?.({
        stage: "processing",
        done: candidates.length + doneFonts,
        total: totalSteps,
      });
    },
    fontUsage,
  );

  stripMetadata(doc);
  const bytes = await doc.save({ useObjectStreams: true });
  onProgress?.({ stage: "done", done: totalSteps, total: totalSteps });
  if (bytes.length >= beforeBytes) {
    return finish(originalBytes(), {
      skippedImages,
      imagesProcessed,
      usedOriginal: true,
      fonts,
    });
  }
  return finish(bytes, {
    skippedImages,
    imagesProcessed,
    usedOriginal: false,
    fonts,
  });
}
