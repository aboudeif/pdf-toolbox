/**
 * File validation that runs on the main thread before any parsing
 * (FR-E1, FR-E2). These are the same rules the engine enforces; they live
 * here so intake can reject bad files without spinning up the worker.
 *
 * - Magic bytes: `%PDF-` must appear within the first 1 KB (ISO 32000
 *   allows the marker anywhere in the first 1,024 bytes, not only offset 0).
 * - Caps: 50 MB per file, 100 MB total per operation.
 * - Warning: files of 25 MB or more are flagged as large/slow.
 *
 * The limits and the magic bytes themselves live in the centralized
 * config (`src/shared/config.ts`) — this module owns the checks, not
 * the numbers.
 */
import {
  LARGE_FILE_WARNING_BYTES,
  MAGIC_SCAN_BYTES,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  PDF_MAGIC_BYTES,
} from "../../shared/config";

// Re-exported so callers (and tests) keep one import for the limits.
export {
  LARGE_FILE_WARNING_BYTES,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
} from "../../shared/config";

export type ValidationErrorCode =
  "NOT_A_PDF" | "FILE_TOO_LARGE" | "TOTAL_TOO_LARGE";

export function hasPdfMagicBytes(head: Uint8Array): boolean {
  if (head.length < PDF_MAGIC_BYTES.length) {
    return false;
  }
  outer: for (let i = 0; i <= head.length - PDF_MAGIC_BYTES.length; i++) {
    for (let j = 0; j < PDF_MAGIC_BYTES.length; j++) {
      if (head[i + j] !== PDF_MAGIC_BYTES[j]) {
        continue outer;
      }
    }
    return true;
  }
  return false;
}

/** Reads the first 1 KB of a File and checks for the `%PDF-` marker. */
export async function checkPdfMagicBytes(file: File): Promise<boolean> {
  const head = new Uint8Array(
    await file.slice(0, MAGIC_SCAN_BYTES).arrayBuffer(),
  );
  return hasPdfMagicBytes(head);
}

export function checkFileSize(
  size: number,
  currentTotalBytes: number,
): ValidationErrorCode | null {
  if (size > MAX_FILE_BYTES) {
    return "FILE_TOO_LARGE";
  }
  if (currentTotalBytes + size > MAX_TOTAL_BYTES) {
    return "TOTAL_TOO_LARGE";
  }
  return null;
}

export function isLargeFile(size: number): boolean {
  return size >= LARGE_FILE_WARNING_BYTES;
}
