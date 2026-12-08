/**
 * Engine barrel — the single entry point the worker loads. Re-exported here
 * so the worker (and tests) import one module instead of the internals.
 */

export { compressPdf } from "./compress";
export { COMPRESS_PRESETS, COMPRESS_PRESET_ORDER } from "./presets";
export type { CompressPresetSettings } from "./presets";
export { analyzePdfSize, analyzePdfSizeFromDoc } from "./breakdown";
export type { FontSizeEntry, PdfSizeBreakdown } from "./breakdown";
export { collectFontUsage } from "./fontUsage";
export type { FontUsage } from "./fontUsage";
export { subsetFontsInDocument } from "./fontSubset";
export type { FontSubsetter } from "./fontSubset";
export { loadFileInfo, loadPdfDocument } from "./load";
export type { LoadedFileInfo, LoadOptions } from "./load";
export { ensurePdfSuffix, mergePdfs } from "./merge";
export { readMetadata, stripMetadata } from "./metadata";
export {
  perPageOutputName,
  splitBaseName,
  splitOutputName,
  splitPdf,
} from "./split";
export { zipOutputs, ensureZipSuffix } from "./zip";
export type {
  CompressJob,
  CompressPreset,
  CompressResult,
  FontSkipReason,
  FontSubsetResult,
  JobOutput,
  JobProgress,
  JobResult,
  MergeJob,
  PageEdit,
  PageRef,
  PdfMetadata,
  ProgressCallback,
  SourceFile,
  SplitJob,
} from "./types";
export { pageEditKey } from "./types";
export { PdfError } from "./errors";
export type { PdfErrorCode } from "./errors";
