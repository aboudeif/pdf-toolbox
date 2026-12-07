// @vitest-environment node
import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import {
  makeFivePagePdf,
  makeOnePagePdf,
  makeTwoPagePdf,
} from "../../test/fixtures/generate";
import { makeSourceFile, readBinaryFixture } from "../../test/fixtures/helpers";
import { extractPageTexts } from "../../test/fixtures/pdf-text";
import { PdfWorkerClient } from "./client";
import type { JobProgress } from "./client";
import { handleWorkerJob, serializeWorkerError } from "./handler";
import type { WorkerRequest, WorkerResponse } from "./handler";

/**
 * In-process stand-in for a real Worker: same postMessage/onmessage shape,
 * but runs the real handler on this thread so the client protocol is
 * exercised in Node without a browser Worker.
 */
class FakeWorker {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminated = false;

  postMessage(data: WorkerRequest): void {
    if (this.terminated) return;
    const onProgress = (p: JobProgress) => {
      this.onmessage?.({
        data: { id: data.id, type: "progress", progress: p },
      } as unknown as MessageEvent<WorkerResponse>);
    };
    void handleWorkerJob(data, onProgress)
      .then((result) => {
        this.onmessage?.({
          data: { id: data.id, type: "result", result },
        } as unknown as MessageEvent<WorkerResponse>);
      })
      .catch((error: unknown) => {
        this.onmessage?.({
          data: {
            id: data.id,
            type: "error",
            error: serializeWorkerError(error),
          },
        } as unknown as MessageEvent<WorkerResponse>);
      });
  }

  terminate(): void {
    this.terminated = true;
  }
}

function makeClient(onProgress?: (p: JobProgress) => void): PdfWorkerClient {
  return new PdfWorkerClient(
    onProgress,
    () => new FakeWorker() as unknown as Worker,
  );
}

describe("PdfWorkerClient", () => {
  it("loads a file and reports its page count", async () => {
    const bytes = await makeTwoPagePdf();
    const client = makeClient();
    const info = await client.loadFile(bytes.buffer as ArrayBuffer);
    expect(info.pageCount).toBe(2);
    expect(info.encrypted).toBe(false);
    client.dispose();
  });

  it("merges through the worker and leaves the caller’s bytes intact", async () => {
    const a = makeSourceFile(await makeTwoPagePdf(), "a.pdf", 2);
    const b = makeSourceFile(await makeOnePagePdf(), "b.pdf", 1);
    const originalLength = a.bytes.byteLength;
    const client = makeClient();
    const result = await client.merge(
      {
        files: [
          { fileId: a.id, range: "" },
          { fileId: b.id, range: "" },
        ],
        pageEdits: new Map(),
        outputName: "merged.pdf",
      },
      [a, b],
    );
    // The client copies then transfers; the caller's buffer must survive.
    expect(a.bytes.byteLength).toBe(originalLength);
    const doc = await PDFDocument.load(result.outputs[0].bytes, {
      updateMetadata: false,
    });
    expect(doc.getPageCount()).toBe(3);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual([
      "Page A-1",
      "Page A-2",
      "Page B-1",
    ]);
    client.dispose();
  });

  it("splits per-page through the worker into one output per page (the UI zips multi-output results into a single ZIP download)", async () => {
    const five = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    const client = makeClient();
    const result = await client.split(
      { fileId: five.id, mode: "perPage" },
      five,
    );
    expect(result.outputs.map((o) => o.name)).toEqual([
      "five-p1.pdf",
      "five-p2.pdf",
      "five-p3.pdf",
      "five-p4.pdf",
      "five-p5.pdf",
    ]);
    for (const output of result.outputs) {
      const doc = await PDFDocument.load(output.bytes, {
        updateMetadata: false,
      });
      expect(doc.getPageCount()).toBe(1);
    }
    client.dispose();
  });

  it("compresses Quick through the worker and reports progress", async () => {
    const file = makeSourceFile(await makeTwoPagePdf(), "two.pdf", 2);
    const stages: string[] = [];
    const client = makeClient((p) => stages.push(p.stage));
    const result = await client.compress(
      {
        fileId: file.id,
        preset: "low",
        mode: "quick",
        jpegQuality: 0,
        downsampleDpi: 0,
      },
      file,
    );
    expect(result.afterBytes).toBeLessThanOrEqual(result.beforeBytes);
    expect(stages).toContain("processing");
    expect(stages).toContain("done");
    client.dispose();
  });

  it("rejects with a typed error for a wrong password", async () => {
    const bytes = readBinaryFixture("encrypted.pdf");
    const client = makeClient();
    await expect(
      client.loadFile(bytes.buffer as ArrayBuffer, { password: "nope" }),
    ).rejects.toMatchObject({
      code: "WRONG_PASSWORD",
    });
    client.dispose();
  });

  it("cancel() rejects the in-flight job and the next call still works", async () => {
    const file = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    const client = makeClient();
    const pending = client.merge(
      {
        files: [{ fileId: file.id, range: "" }],
        pageEdits: new Map(),
        outputName: "merged.pdf",
      },
      [file],
    );
    client.cancel();
    await expect(pending).rejects.toThrow(/cancelled/);
    // A fresh worker is spawned for the next call.
    const result = await client.merge(
      {
        files: [{ fileId: file.id, range: "" }],
        pageEdits: new Map(),
        outputName: "merged.pdf",
      },
      [file],
    );
    const doc = await PDFDocument.load(result.outputs[0].bytes, {
      updateMetadata: false,
    });
    expect(doc.getPageCount()).toBe(5);
    client.dispose();
  });
});
