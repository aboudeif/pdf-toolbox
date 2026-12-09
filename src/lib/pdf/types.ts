/**
 * Shared data model for the PDF engine (src/lib/pdf).
 *
 * Pure data types only — no React, no DOM, no pdf-lib imports here, so the
 * UI stream and the worker client can import this module freely.
 * (One exception: {@link CompressResult} references {@link PdfSizeBreakdown}
 * as a type-only import from `./breakdown`, which is erased at compile
 * time and creates no runtime dependency.)
 */

import type { PdfSizeBreakdown } from "./breakdown";

/** Re-exported so UI code can type breakdowns from the types module. */
export type { PdfSizeBreakdown } from "./breakdown";

export interface SourceFile {
  id: string;
  name: string;
  size: number;
  bytes: ArrayBuffer;
  pageCount: number;
  encrypted: boolean;
  password?: string;
}

export type PageRef = { fileId: string; pageIndex: number };

export type PageEdit = { rotate: 0 | 90 | 180 | 270; deleted: boolean };

/** Key for a {@link PageEdit} inside a {@link MergeJob}'s `pageEdits` map. */
export function pageEditKey(fileId: string, pageIndex: number): string {
  return `${fileId}:${pageIndex}`;
}

export interface MergeJob {
  files: { fileId: string; range: string }[];
  pageEdits: Map<string, PageEdit>;
  outputName: string;
}

export interface SplitJob {
  fileId: string;
  mode: "ranges" | "extract" | "perPage" | "everyN" | "atPages";
  ranges?: string[];
  pages?: number[];
  n?: number;
  at?: number[];
  /**
   * Grid edits (rotate/delete) from the thumbnail grid, keyed by
   * {@link pageEditKey}. Optional: a job without edits splits the file
   * as-is. Crosses into the worker via structured clone (Map survives),
   * exactly like {@link MergeJob.pageEdits}.
   */
  pageEdits?: Map<string, PageEdit>;
}

export type CompressPreset = "low" | "recommended" | "extreme";

export interface CompressJob {
  fileId: string;
  preset: CompressPreset;
  mode: "quick" | "smart";
  jpegQuality: number;
  downsampleDpi: number;
}

export interface JobOutput {
  name: string;
  bytes: Uint8Array;
}

export interface JobResult {
  outputs: JobOutput[];
  beforeBytes: number;
  afterBytes: number;
}

export interface CompressResult extends JobResult {
  skippedImages: number;
  imagesProcessed: number;
  usedOriginal: boolean;
  /** Breakdown of the input file, computed from the loaded document. */
  breakdownBefore: PdfSizeBreakdown;
  /** Breakdown of the returned output (original bytes when usedOriginal). */
  breakdownAfter: PdfSizeBreakdown;
  /**
   * One entry per embedded font the subsetter looked at. Empty when the
   * input has no embedded fonts.
   */
  fonts: FontSubsetResult[];
}

/** Why an embedded font was left untouched by the subsetter. */
export type FontSkipReason =
  | "no-unused-glyphs" // subsetting would save nothing: every glyph is used
  | "not-subsettable" // font program type we cannot subset (Type 1)
  | "subset-failed" // subsetting threw; the original font was kept
  | "unused" // the font is never shown anywhere in the document
  | "unmapped-glyphs" // some shown code maps to no Unicode; dropping it would lose a glyph
  | "cid-map-not-identity"; // CID font whose CID->GID map is not the identity; subsetting would remap its glyphs

export interface FontSubsetResult {
  /** BaseFont name, subset prefix already stripped. */
  name: string;
  /** Raw bytes of the embedded font program before subsetting. */
  beforeBytes: number;
  /** Raw bytes of the embedded font program after subsetting. */
  afterBytes: number;
  /** True when the font was left untouched, with the reason why. */
  skipped: boolean;
  skipReason?: FontSkipReason;
  /**
   * True when the font had COLR/CPAL colour tables that the subsetter
   * drops: its colour glyphs (emoji) render monochrome afterwards.
   * Only set when the font was actually subset.
   */
  colorLost?: boolean;
}

/** Staged, determinate progress reported by engine functions and the worker. */
export interface JobProgress {
  stage: string;
  done: number;
  total: number;
}

export type ProgressCallback = (p: JobProgress) => void;

export interface PdfMetadata {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  creator?: string;
  producer?: string;
  creationDate?: Date;
  modificationDate?: Date;
}
