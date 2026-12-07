/**
 * Font subsetting for Smart compress (FR-C1, 0.1.1).
 *
 * For each embedded font program the usage walker found, keep only the
 * glyphs actually shown with it: decode the program, subset it with
 * HarfBuzz (see `subsetCore.ts`), and write the smaller program back
 * into the same stream. The rules that keep the output safe:
 *
 * - Subset per FontFile stream object (the subsetting unit), never per
 *   font dict — two dicts can share one program.
 * - Keep-if-smaller per font: a subset that is not smaller than the
 *   original leaves the font untouched.
 * - Never subset a font with unmapped glyph codes (`hasUnmappedCodes`):
 *   a code with no Unicode mapping would lose its glyph silently.
 * - Never subset Type 1 programs (`FontFile`): the wasm subsetter does
 *   not handle them.
 * - A font that is never shown at all is left alone, not emptied.
 * - Any failure subsets nothing for that font: the original program
 *   stays and the font is reported skipped with a reason.
 *
 * The wasm subsetter drops COLR/CPAL colour tables, so a subset colour
 * font renders monochrome afterwards. That is reported per font
 * (`colorLost`) and in the UI/docs — it is a real trade-off, not a
 * silent change.
 */

import { zlibSync } from "fflate";
import {
  decodePDFRawStream,
  PDFArray,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFStream,
} from "@cantoo/pdf-lib";

import { hasColorTables } from "./subsetCore";
import { collectFontUsage, type FontUsage } from "./fontUsage";
import type { FontSkipReason, FontSubsetResult } from "./types";

/** Injectable subsetter, so tests can stub the wasm. */
export interface FontSubsetter {
  subset(
    fontBytes: Uint8Array,
    codePoints: Iterable<number>,
  ): Promise<Uint8Array>;
}

function filterNames(stream: PDFStream): string[] {
  const filter = stream.dict.lookup(PDFName.of("Filter"));
  if (filter instanceof PDFName) return [filter.asString()];
  if (filter instanceof PDFArray) {
    return filter
      .asArray()
      .filter((entry): entry is PDFName => entry instanceof PDFName)
      .map((entry) => entry.asString());
  }
  return [];
}

function decodeFontBytes(stream: PDFStream): Uint8Array {
  if (stream instanceof PDFRawStream) {
    return decodePDFRawStream(stream).decode();
  }
  return stream.getContents();
}

function skippedResult(
  usage: FontUsage,
  beforeBytes: number,
  reason: FontSkipReason,
): FontSubsetResult {
  return {
    name: usage.name,
    beforeBytes,
    afterBytes: beforeBytes,
    skipped: true,
    skipReason: reason,
  };
}

/**
 * Subset every embedded font in `doc` that can safely shrink.
 *
 * `loadSubsetter` is called at most once, and only when at least one
 * font is actually a subsetting candidate — the ~684 KB wasm is never
 * fetched for a font-free file or for Quick compress. Progress is
 * reported per font through `onFont(done, total)`.
 */
export async function subsetFontsInDocument(
  doc: PDFDocument,
  loadSubsetter: () => Promise<FontSubsetter>,
  onFont?: (done: number, total: number) => void,
  /** Pre-collected usage (avoids walking the content streams twice). */
  usage: FontUsage[] = collectFontUsage(doc),
): Promise<FontSubsetResult[]> {
  const results: FontSubsetResult[] = [];
  if (usage.length === 0) return results;

  const candidates = usage.filter(
    (entry) =>
      entry.kind !== "FontFile" &&
      entry.codePoints.size > 0 &&
      !entry.hasUnmappedCodes,
  );

  let subsetter: FontSubsetter | undefined;
  if (candidates.length > 0) {
    try {
      subsetter = await loadSubsetter();
    } catch {
      // The wasm could not load: every candidate is skipped with a
      // reason and the file stays valid — subsetting never fails a job.
      subsetter = undefined;
    }
  }

  let done = 0;
  for (const entry of usage) {
    const beforeBytes = entry.stream.getContents().length;
    if (entry.kind === "FontFile") {
      results.push(skippedResult(entry, beforeBytes, "not-subsettable"));
    } else if (entry.codePoints.size === 0) {
      results.push(skippedResult(entry, beforeBytes, "unused"));
    } else if (entry.hasUnmappedCodes) {
      results.push(skippedResult(entry, beforeBytes, "unmapped-glyphs"));
    } else if (!subsetter) {
      results.push(skippedResult(entry, beforeBytes, "subset-failed"));
    } else {
      results.push(await subsetOneFont(entry, beforeBytes, subsetter));
    }
    done += 1;
    onFont?.(done, usage.length);
  }
  return results;
}

async function subsetOneFont(
  entry: FontUsage,
  beforeBytes: number,
  subsetter: FontSubsetter,
): Promise<FontSubsetResult> {
  let decoded: Uint8Array;
  try {
    decoded = decodeFontBytes(entry.stream);
  } catch {
    return skippedResult(entry, beforeBytes, "subset-failed");
  }
  const colorLost = hasColorTables(decoded);
  let subset: Uint8Array;
  try {
    subset = await subsetter.subset(decoded, entry.codePoints);
  } catch {
    return skippedResult(entry, beforeBytes, "subset-failed");
  }
  if (subset.length >= decoded.length) {
    return skippedResult(entry, beforeBytes, "no-unused-glyphs");
  }

  // Write the subset back into the same stream. A FlateDecode program
  // stays FlateDecode (re-compressed); anything else is stored raw with
  // the filter removed. The writer fixes /Length on save; /Length1 —
  // the clear-text program length — is updated by hand.
  //
  // Keep-if-smaller is judged on the *stored* bytes, not the decoded
  // program: a subset can be smaller decoded yet compress worse than
  // the original stream (e.g. an already well-compressed small font),
  // and storing that would grow the file. Nothing is mutated until
  // the stored form is known to be smaller.
  const filters = filterNames(entry.stream);
  let stored: Uint8Array;
  if (filters.length === 1 && filters[0] === "FlateDecode") {
    stored = zlibSync(subset, { level: 9 });
  } else {
    stored = subset;
  }
  if (stored.length >= beforeBytes) {
    return skippedResult(entry, beforeBytes, "no-unused-glyphs");
  }
  if (filters.length !== 1 || filters[0] !== "FlateDecode") {
    entry.stream.dict.delete(PDFName.of("Filter"));
    entry.stream.dict.delete(PDFName.of("DecodeParms"));
  }
  entry.stream.updateContents(stored);
  entry.stream.dict.set(PDFName.of("Length1"), PDFNumber.of(subset.length));
  return {
    name: entry.name,
    beforeBytes,
    afterBytes: stored.length,
    skipped: false,
    colorLost: colorLost || undefined,
  };
}
