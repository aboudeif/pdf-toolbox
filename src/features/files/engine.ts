/**
 * Engine bridge — the single place UI code reaches the PDF engine
 * (src/lib/pdf/*, src/lib/worker/*, src/lib/download/*, src/shared/range/*).
 *
 * The worker client and range parser are reached through lazy dynamic
 * imports so the engine (and pdf-lib) stay out of the first paint. The
 * download and ZIP helpers are imported statically instead: they are tiny
 * UI plumbing (no PDF library), and a download is the last step of every
 * job — it must work offline in an already-loaded tab (FR-E8/AC-12),
 * which a lazy chunk fetch cannot guarantee once the network is gone.
 * Tests inject doubles through `EngineOverrides` instead. Type-only
 * imports are erased at runtime, so they are safe here.
 */
import { downloadBlob, sanitizeFilename } from "../../lib/download";
import { zipOutputs } from "../../lib/pdf/zip";
import type {
  CompressJob,
  CompressPreset,
  CompressResult,
  JobOutput,
  JobResult,
  MergeJob,
  PageEdit,
  PageRef,
  SourceFile,
  SplitJob,
} from "../../lib/pdf/types";
import type { ParsePageRangeResult } from "../../shared/range/parse";
import type {
  JobProgress,
  PdfWorkerClient,
  ProgressCallback,
} from "../../lib/worker/client";

export { pageEditKey } from "../../lib/pdf/types";
export type {
  CompressJob,
  CompressPreset,
  CompressResult,
  JobOutput,
  JobProgress,
  JobResult,
  MergeJob,
  PageEdit,
  PageRef,
  PdfWorkerClient,
  SourceFile,
  SplitJob,
};

export type ParsePageRangeFn = (
  input: string,
  pageCount: number,
) => ParsePageRangeResult;

export type DownloadBlobFn = (
  bytes: Uint8Array,
  filename: string,
  mime?: string,
  // Async since v0.2.0: under Tauri the save goes through the native
  // dialog + fs write, which is asynchronous (and throws on write
  // failure). The web path still completes synchronously inside the
  // returned promise.
) => Promise<void>;
export type SanitizeFilenameFn = (name: string, fallback: string) => string;
export type ZipOutputsFn = (outputs: JobOutput[], zipName: string) => JobOutput;

export interface EngineOverrides {
  client?: PdfWorkerClient;
  parsePageRange?: ParsePageRangeFn;
  downloadBlob?: DownloadBlobFn;
  sanitizeFilename?: SanitizeFilenameFn;
  zipOutputs?: ZipOutputsFn;
}

export async function loadWorkerClient(
  onProgress?: ProgressCallback,
): Promise<PdfWorkerClient> {
  const { PdfWorkerClient } = await import("../../lib/worker/client");
  return new PdfWorkerClient(onProgress);
}

export async function loadParsePageRange(): Promise<ParsePageRangeFn> {
  const { parsePageRange } = await import("../../shared/range/parse");
  return parsePageRange;
}

export async function loadDownload(): Promise<{
  downloadBlob: DownloadBlobFn;
  sanitizeFilename: SanitizeFilenameFn;
}> {
  // Statically imported above (see header): no runtime fetch, so this
  // works offline in an already-loaded tab.
  return { downloadBlob, sanitizeFilename };
}

export async function loadZipOutputs(): Promise<ZipOutputsFn> {
  // Statically imported above (see header): no runtime fetch, so this
  // works offline in an already-loaded tab.
  return zipOutputs;
}
