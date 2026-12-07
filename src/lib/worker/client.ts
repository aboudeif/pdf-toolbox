/**
 * `PdfWorkerClient` — the UI-side handle to the PDF worker.
 *
 * Contract (shared with the UI stream — do not change these signatures
 * without a recorded reason):
 * - methods copy-then-transfer buffers internally; callers keep their bytes
 * - `cancel()` terminates the current worker and the next call spawns a
 *   fresh one
 * - progress is reported through the constructor callback
 *
 * The worker constructor is imported lazily (`?worker`), so the worker
 * chunk — including @cantoo/pdf-lib — is fetched only on first use.
 * A custom `workerFactory` can be injected (tests use a fake worker that
 * runs the real handler in-process).
 */

import { PdfError } from "../pdf/errors";
import type {
  CompressJob,
  CompressResult,
  JobResult,
  MergeJob,
  SourceFile,
  SplitJob,
} from "../pdf/types";
import type { JobProgress } from "../pdf/types";
import type { LoadedFileInfo } from "../pdf/load";
import type { WorkerRequest, WorkerResponse } from "./handler";

export type { JobProgress } from "../pdf/types";
export type ProgressCallback = (p: JobProgress) => void;

export type WorkerFactory = () => Promise<Worker> | Worker;

async function defaultWorkerFactory(): Promise<Worker> {
  const module = await import("./pdf.worker?worker");
  return new module.default();
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

export class PdfWorkerClient {
  private worker: Worker | null = null;
  private workerPromise: Promise<Worker> | null = null;
  private pending = new Map<string, Pending>();
  private nextId = 0;
  /**
   * Bumped by cancel(). A worker created before a cancel must never serve
   * a job started after it — without this, cancel() racing worker creation
   * would let the cancelled job run anyway.
   */
  private generation = 0;
  private readonly onProgress?: ProgressCallback;
  private readonly workerFactory: WorkerFactory;

  constructor(
    onProgress?: ProgressCallback,
    workerFactory: WorkerFactory = defaultWorkerFactory,
  ) {
    this.onProgress = onProgress;
    this.workerFactory = workerFactory;
  }

  private ensureWorker(): Promise<Worker> {
    if (this.worker) return Promise.resolve(this.worker);
    if (!this.workerPromise) {
      const generation = this.generation;
      this.workerPromise = Promise.resolve()
        .then(() => this.workerFactory())
        .then((worker) => {
          if (generation !== this.generation) {
            worker.terminate();
            this.workerPromise = null;
            throw new Error("Job cancelled.");
          }
          worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
            this.handleMessage(event.data);
          };
          worker.onerror = () => {
            const error = new Error("The PDF worker failed unexpectedly.");
            for (const [, pending] of this.pending) pending.reject(error);
            this.pending.clear();
          };
          this.worker = worker;
          return worker;
        })
        .catch((error: unknown) => {
          // Never cache a failed worker: the next call retries fresh.
          this.workerPromise = null;
          throw error;
        });
    }
    return this.workerPromise;
  }

  private handleMessage(response: WorkerResponse): void {
    if (response.type === "progress") {
      this.onProgress?.(response.progress);
      return;
    }
    const pending = this.pending.get(response.id);
    if (!pending) return;
    this.pending.delete(response.id);
    if (response.type === "result") {
      pending.resolve(response.result);
    } else {
      const { code, message } = response.error;
      pending.reject(
        code
          ? new PdfError(code as PdfError["code"], message)
          : new Error(message),
      );
    }
  }

  private async call<T>(
    type: WorkerRequest["type"],
    payload: WorkerRequest["payload"],
    transfer: Transferable[],
  ): Promise<T> {
    const worker = await this.ensureWorker();
    const id = `job-${++this.nextId}`;
    const result = new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value: unknown) => resolve(value as T),
        reject,
      });
    });
    worker.postMessage({ id, type, payload } as WorkerRequest, transfer);
    return result;
  }

  async loadFile(
    bytes: ArrayBuffer,
    opts?: { password?: string },
  ): Promise<LoadedFileInfo> {
    const copy = bytes.slice(0);
    return this.call<LoadedFileInfo>(
      "loadFile",
      { bytes: copy, password: opts?.password },
      [copy],
    );
  }

  async merge(job: MergeJob, files: SourceFile[]): Promise<JobResult> {
    const copies = files.map((file) => ({
      ...file,
      bytes: file.bytes.slice(0),
    }));
    return this.call<JobResult>(
      "merge",
      { job, files: copies },
      copies.map((file) => file.bytes),
    );
  }

  async split(job: SplitJob, file: SourceFile): Promise<JobResult> {
    const copy = { ...file, bytes: file.bytes.slice(0) };
    return this.call<JobResult>("split", { job, file: copy }, [copy.bytes]);
  }

  async compress(job: CompressJob, file: SourceFile): Promise<CompressResult> {
    const copy = { ...file, bytes: file.bytes.slice(0) };
    return this.call<CompressResult>("compress", { job, file: copy }, [
      copy.bytes,
    ]);
  }

  /** Terminate the current worker; the next call spawns a fresh one. */
  cancel(): void {
    this.generation++;
    const error = new Error("Job cancelled.");
    for (const [, pending] of this.pending) pending.reject(error);
    this.pending.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    // A worker still being created is terminated by ensureWorker's
    // generation check when its factory promise resolves.
    this.workerPromise = null;
  }

  dispose(): void {
    this.cancel();
  }
}
