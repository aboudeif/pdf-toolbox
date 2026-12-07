/**
 * Dedicated Web Worker wrapping the PDF engine (FR-E4).
 *
 * Thin wiring only: all job logic lives in `handler.ts` (unit-testable in
 * Node). The worker chunk is fetched only when the client constructs the
 * worker, so @cantoo/pdf-lib (~0.6 MB) is never part of the first paint.
 *
 * Cancellation is termination: the client calls `worker.terminate()` and
 * spawns a fresh worker for the next job.
 */

import type { JobProgress, JobResult } from "../pdf/types";
import { handleWorkerJob, serializeWorkerError } from "./handler";
import type { WorkerRequest, WorkerResponse } from "./handler";

// `DedicatedWorkerGlobalScope` is not in the DOM lib; use a minimal
// structural type for the two members this file touches.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void;
};

function transferablesFor(result: unknown): Transferable[] {
  if (
    typeof result === "object" &&
    result !== null &&
    "outputs" in result &&
    Array.isArray((result as JobResult).outputs)
  ) {
    return (result as JobResult).outputs.map((output) => output.bytes.buffer);
  }
  return [];
}

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  const postProgress = (progress: JobProgress) => {
    const response: WorkerResponse = {
      id: request.id,
      type: "progress",
      progress,
    };
    scope.postMessage(response);
  };
  void handleWorkerJob(request, postProgress)
    .then((result) => {
      const response: WorkerResponse = {
        id: request.id,
        type: "result",
        result,
      };
      scope.postMessage(response, transferablesFor(result));
    })
    .catch((error: unknown) => {
      const response: WorkerResponse = {
        id: request.id,
        type: "error",
        error: serializeWorkerError(error),
      };
      scope.postMessage(response);
    });
};
