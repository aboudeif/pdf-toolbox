/**
 * Merge: one output PDF built from the selected pages of several sources,
 * in file order. Pages keep their own size and orientation and their text
 * stays selectable (pages are copied, never rasterised).
 *
 * Files are loaded sequentially, one document at a time; each source
 * document is released after its pages are copied.
 */

import { PDFDocument, degrees } from "@cantoo/pdf-lib";

import { ensurePdfSuffix } from "../../shared/naming";
import { parsePageRange } from "../../shared/range/parse";
import { loadPdfDocument } from "./load";
import type {
  JobResult,
  MergeJob,
  ProgressCallback,
  SourceFile,
} from "./types";
import { pageEditKey } from "./types";

// Re-exported: the suffix helper lives in the shared naming module
// (single home for output naming); this keeps `import {
// ensurePdfSuffix } from "./merge"` working for existing callers.
export { ensurePdfSuffix } from "../../shared/naming";

export async function mergePdfs(
  job: MergeJob,
  files: SourceFile[],
  onProgress?: ProgressCallback,
): Promise<JobResult> {
  if (job.files.length === 0) {
    throw new Error("Cannot merge: no files were provided.");
  }
  const byId = new Map(files.map((file) => [file.id, file]));

  // Total selected pages, for determinate progress. Ranges are parsed here
  // (and re-parsed nowhere else) so a bad range fails before any work.
  const plan: { file: SourceFile; indices: number[] }[] = [];
  let totalPages = 0;
  for (const entry of job.files) {
    const file = byId.get(entry.fileId);
    if (!file)
      throw new Error(`Cannot merge: file "${entry.fileId}" was not found.`);
    const parsed = parsePageRange(entry.range, file.pageCount);
    if (!parsed.ok) {
      // Internal diagnostic only: the key, never a user-facing sentence.
      throw new Error(
        `Invalid page range for "${file.name}" (${parsed.error.key}).`,
      );
    }
    plan.push({ file, indices: parsed.pages });
    totalPages += parsed.pages.length;
  }
  if (totalPages === 0) {
    throw new Error("Cannot merge: the selected ranges contain no pages.");
  }

  const out = await PDFDocument.create();
  let beforeBytes = 0;
  let donePages = 0;
  onProgress?.({ stage: "building", done: 0, total: totalPages });
  for (const { file, indices } of plan) {
    beforeBytes += file.size;
    const src = await loadPdfDocument(new Uint8Array(file.bytes), {
      password: file.password,
    });
    const copied = await out.copyPages(src, indices);
    for (let i = 0; i < copied.length; i++) {
      const page = copied[i];
      const edit = job.pageEdits.get(pageEditKey(file.id, indices[i]));
      if (edit?.deleted) continue;
      if (edit && edit.rotate !== 0) {
        const current = page.getRotation().angle;
        page.setRotation(degrees((current + edit.rotate) % 360));
      }
      out.addPage(page);
    }
    donePages += indices.length;
    onProgress?.({ stage: "building", done: donePages, total: totalPages });
    // `src` drops out of scope here; the parsed document is released.
  }

  const bytes = await out.save({ useObjectStreams: true });
  onProgress?.({ stage: "done", done: totalPages, total: totalPages });
  return {
    outputs: [{ name: ensurePdfSuffix(job.outputName), bytes }],
    beforeBytes,
    afterBytes: bytes.length,
  };
}
