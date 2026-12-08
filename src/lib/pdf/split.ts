/**
 * Split: one source PDF into several output PDFs.
 *
 * Modes: `ranges` (one file per range), `extract` (one file from a visual
 * selection), `perPage` (one file per page — the caller zips the outputs
 * with {@link zipOutputs} for a single ZIP download), `everyN` (chunks of
 * N pages) and `atPages` (segments split at the given 1-based page
 * numbers: a split at page 3 of a 5-page file yields 1–2 and 3–5).
 *
 * Naming (FR-B6): `<source>-p<first>-<last>.pdf`, per-page
 * `<source>-p<N>.pdf`.
 */

import { degrees, PDFDocument } from "@cantoo/pdf-lib";

import { parsePageRange } from "../../shared/range/parse";
import { loadPdfDocument } from "./load";
import { ensurePdfSuffix } from "./merge";
import type {
  JobResult,
  PageEdit,
  ProgressCallback,
  SourceFile,
  SplitJob,
} from "./types";
import { pageEditKey } from "./types";

/** File stem: the name without a trailing `.pdf` (case-insensitive). */
export function splitBaseName(fileName: string): string {
  return fileName.toLowerCase().endsWith(".pdf")
    ? fileName.slice(0, -".pdf".length)
    : fileName;
}

export function splitOutputName(
  sourceName: string,
  first: number,
  last: number,
): string {
  return ensurePdfSuffix(`${splitBaseName(sourceName)}-p${first}-${last}`);
}

export function perPageOutputName(sourceName: string, page: number): string {
  return ensurePdfSuffix(`${splitBaseName(sourceName)}-p${page}`);
}

/**
 * Copy `indices` (0-based) of `src` into a fresh document, applying the
 * grid rotations for the kept pages. Rotations compose with the page's
 * existing rotation instead of replacing it.
 */
async function buildSubdoc(
  src: PDFDocument,
  indices: number[],
  rotations?: Map<number, PageEdit["rotate"]>,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const copied = await doc.copyPages(src, indices);
  for (let i = 0; i < copied.length; i++) {
    const page = copied[i];
    if (!page) {
      continue;
    }
    const rotate = rotations?.get(indices[i] as number) ?? 0;
    if (rotate) {
      const current = page.getRotation().angle;
      page.setRotation(
        degrees(((current + rotate) % 360) as 0 | 90 | 180 | 270),
      );
    }
    doc.addPage(page);
  }
  return doc.save({ useObjectStreams: true });
}

function toOneBased(indices: number[]): { first: number; last: number } {
  return { first: indices[0] + 1, last: indices[indices.length - 1] + 1 };
}

export async function splitPdf(
  job: SplitJob,
  file: SourceFile,
  onProgress?: ProgressCallback,
): Promise<JobResult> {
  const src = await loadPdfDocument(new Uint8Array(file.bytes), {
    password: file.password,
  });
  const pageCount = src.getPageCount();
  if (pageCount < 1) {
    throw new Error(`Cannot split "${file.name}": the file has no pages.`);
  }

  // Grid edits (FR-D5): deleted pages are dropped from every output and
  // rotations are recorded per original page index for buildSubdoc.
  const pageEdits = job.pageEdits;
  const rotations = new Map<number, PageEdit["rotate"]>();
  const applyEdits = (indices: number[]): number[] => {
    const kept: number[] = [];
    for (const index of indices) {
      const edit = pageEdits?.get(pageEditKey(job.fileId, index));
      if (edit?.deleted) {
        continue;
      }
      if (edit && edit.rotate) {
        rotations.set(index, edit.rotate);
      }
      kept.push(index);
    }
    return kept;
  };

  // Plan every output first so bad input fails before any document is built.
  const plan: { indices: number[]; name: string }[] = [];
  switch (job.mode) {
    case "ranges": {
      if (!job.ranges || job.ranges.length === 0) {
        throw new Error("Cannot split: no ranges were provided.");
      }
      for (const range of job.ranges) {
        const parsed = parsePageRange(range, pageCount);
        if (!parsed.ok) {
          // Internal diagnostic only: the key, never a user-facing
          // sentence — the UI maps failures to the generic error message.
          throw new Error(
            `Invalid page range "${range}" (${parsed.error.key}).`,
          );
        }
        const indices = applyEdits(parsed.pages);
        if (indices.length === 0) {
          throw new Error(
            `Invalid page range "${range}": it selects no pages (the selected pages were deleted in the grid).`,
          );
        }
        const { first, last } = toOneBased(indices);
        plan.push({
          indices,
          name: splitOutputName(file.name, first, last),
        });
      }
      break;
    }
    case "extract": {
      if (!job.pages || job.pages.length === 0) {
        throw new Error("Cannot split: no pages were selected.");
      }
      const sorted = [...new Set(job.pages)].sort((a, b) => a - b);
      for (const index of sorted) {
        if (index < 0 || index >= pageCount) {
          throw new Error(
            `Cannot split: page ${index + 1} is out of range. This file has ${pageCount} page${pageCount === 1 ? "" : "s"}.`,
          );
        }
      }
      const indices = applyEdits(sorted);
      if (indices.length === 0) {
        throw new Error(
          "Cannot split: the selected pages were all deleted in the grid.",
        );
      }
      const { first, last } = toOneBased(indices);
      plan.push({ indices, name: splitOutputName(file.name, first, last) });
      break;
    }
    case "perPage": {
      for (let i = 0; i < pageCount; i++) {
        // Deleted pages produce no output file of their own.
        if (applyEdits([i]).length === 0) {
          continue;
        }
        plan.push({ indices: [i], name: perPageOutputName(file.name, i + 1) });
      }
      break;
    }
    case "everyN": {
      const n = job.n ?? 0;
      if (!Number.isInteger(n) || n < 1) {
        throw new Error(
          'Cannot split: "every N pages" needs N to be a whole number of 1 or more.',
        );
      }
      for (let start = 0; start < pageCount; start += n) {
        const chunk = Array.from(
          { length: Math.min(n, pageCount - start) },
          (_, i) => start + i,
        );
        const indices = applyEdits(chunk);
        if (indices.length === 0) {
          continue;
        }
        const { first, last } = toOneBased(indices);
        plan.push({ indices, name: splitOutputName(file.name, first, last) });
      }
      break;
    }
    case "atPages": {
      if (!job.at || job.at.length === 0) {
        throw new Error("Cannot split: no split points were provided.");
      }
      const at = [...new Set(job.at)].sort((a, b) => a - b);
      for (const page of at) {
        if (!Number.isInteger(page) || page < 2 || page > pageCount) {
          throw new Error(
            `Cannot split: split point ${page} is out of range. Split points must be between 2 and ${pageCount}.`,
          );
        }
      }
      let start = 0;
      const pushSegment = (end: number) => {
        const segment = Array.from(
          { length: end - start },
          (_, i) => start + i,
        );
        const indices = applyEdits(segment);
        if (indices.length > 0) {
          const { first, last } = toOneBased(indices);
          plan.push({
            indices,
            name: splitOutputName(file.name, first, last),
          });
        }
      };
      for (const boundary of at) {
        pushSegment(boundary - 1);
        start = boundary - 1;
      }
      pushSegment(pageCount);
      break;
    }
  }

  if (plan.length === 0) {
    throw new Error(
      "Cannot split: no pages remain after the grid edits (all pages were deleted).",
    );
  }

  const outputs: { name: string; bytes: Uint8Array }[] = [];
  let afterBytes = 0;
  onProgress?.({ stage: "building", done: 0, total: plan.length });
  for (let i = 0; i < plan.length; i++) {
    const bytes = await buildSubdoc(src, plan[i].indices, rotations);
    outputs.push({ name: plan[i].name, bytes });
    afterBytes += bytes.length;
    onProgress?.({ stage: "building", done: i + 1, total: plan.length });
  }
  onProgress?.({ stage: "done", done: plan.length, total: plan.length });
  return { outputs, beforeBytes: file.size, afterBytes };
}
