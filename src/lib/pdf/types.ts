/**
 * Shared data model for the PDF engine (src/lib/pdf).
 *
 * Pure data types only — no React, no DOM, no pdf-lib imports here, so the
 * UI stream and the worker client can import this module freely.
 */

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
