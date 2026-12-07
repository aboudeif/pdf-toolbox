/**
 * Worker job dispatch: the message protocol between the UI thread and the
 * PDF worker, without any `Worker` global — this module is unit-testable in
 * Node. `pdf.worker.ts` is the thin wiring that connects it to
 * `self.onmessage` / `postMessage`.
 *
 * Protocol: `{ id, type, payload }` in, `{ id, type: 'result'|'error'|'progress', ... }`
 * out. Jobs run sequentially: the client never has more than one job in
 * flight per worker, and each job loads one source document at a time.
 */

import { compressPdf } from "../pdf/compress";
import { loadFileInfo } from "../pdf/load";
import { mergePdfs } from "../pdf/merge";
import { splitPdf } from "../pdf/split";
import type {
  CompressJob,
  JobProgress,
  MergeJob,
  ProgressCallback,
  SourceFile,
  SplitJob,
} from "../pdf/types";
import { PdfError } from "../pdf/errors";

export type WorkerRequest =
  | {
      id: string;
      type: "loadFile";
      payload: { bytes: ArrayBuffer; password?: string };
    }
  | {
      id: string;
      type: "merge";
      payload: { job: MergeJob; files: SourceFile[] };
    }
  | { id: string; type: "split"; payload: { job: SplitJob; file: SourceFile } }
  | {
      id: string;
      type: "compress";
      payload: { job: CompressJob; file: SourceFile };
    };

export type WorkerResponse =
  | { id: string; type: "result"; result: unknown }
  | { id: string; type: "error"; error: { code?: string; message: string } }
  | { id: string; type: "progress"; progress: JobProgress };

export function serializeWorkerError(error: unknown): {
  code?: string;
  message: string;
} {
  if (error instanceof PdfError)
    return { code: error.code, message: error.message };
  return {
    message: error instanceof Error ? error.message : "Unknown PDF error",
  };
}

export async function handleWorkerJob(
  request: WorkerRequest,
  onProgress: ProgressCallback,
): Promise<unknown> {
  switch (request.type) {
    case "loadFile": {
      onProgress({ stage: "parsing", done: 0, total: 1 });
      const info = await loadFileInfo(new Uint8Array(request.payload.bytes), {
        password: request.payload.password,
      });
      onProgress({ stage: "done", done: 1, total: 1 });
      return info;
    }
    case "merge": {
      const { job, files } = request.payload;
      return mergePdfs(job, files, onProgress);
    }
    case "split": {
      const { job, file } = request.payload;
      // Per-page outputs are NOT pre-zipped here: the UI zips multi-output
      // results itself (downloadResult), so the result panel can honestly
      // report "5 files" + "Download ZIP" with the right filename and MIME
      // instead of "1 file" + "Download" for what is actually a ZIP.
      return splitPdf(job, file, onProgress);
    }
    case "compress": {
      const { job, file } = request.payload;
      // No codec is passed here: in the worker the DOM codec is created
      // lazily inside compressPdf (createImageBitmap + canvas exist in a
      // worker scope). Tests inject a stub codec by calling compressPdf
      // directly.
      return compressPdf(job, file, undefined, onProgress);
    }
  }
}
