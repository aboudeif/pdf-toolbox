/**
 * File validation that runs on the main thread before any parsing
 * (FR-E1, FR-E2). These are the same rules the engine enforces; they live
 * here so intake can reject bad files without spinning up the worker.
 *
 * - Magic bytes: `%PDF-` must appear within the first 1 KB (ISO 32000
 *   allows the marker anywhere in the first 1,024 bytes, not only offset 0).
 * - Caps: 50 MB per file, 100 MB total per operation.
 * - Warning: files of 25 MB or more are flagged as large/slow.
 */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
export const LARGE_FILE_WARNING_BYTES = 25 * 1024 * 1024;
export const MAGIC_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-

export type ValidationErrorCode =
  "NOT_A_PDF" | "FILE_TOO_LARGE" | "TOTAL_TOO_LARGE";

export function hasPdfMagicBytes(head: Uint8Array): boolean {
  if (head.length < MAGIC_BYTES.length) {
    return false;
  }
  outer: for (let i = 0; i <= head.length - MAGIC_BYTES.length; i++) {
    for (let j = 0; j < MAGIC_BYTES.length; j++) {
      if (head[i + j] !== MAGIC_BYTES[j]) {
        continue outer;
      }
    }
    return true;
  }
  return false;
}

/** Reads the first 1 KB of a File and checks for the `%PDF-` marker. */
export async function checkPdfMagicBytes(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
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
