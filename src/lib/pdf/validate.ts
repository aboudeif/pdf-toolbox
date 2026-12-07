/**
 * Cheap pre-parse validation gates (doc 02 FR-E1/FR-E2): magic bytes and size
 * caps. These run before any `PDFDocument.load()` so an oversized or
 * non-PDF file is rejected without paying the parse cost.
 *
 * All helpers are pure and UI-free; they return data the UI turns into
 * messages.
 */

import { PdfError } from "./errors";

/** Maximum size of a single file: 50 MB. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/** Maximum combined size of all files in one operation: 100 MB. */
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;

/**
 * Warn once a file reaches this size (25 MB). The documented warning band is
 * 25–30 MB; the lower bound is used so the warning always appears in time.
 */
export const LARGE_FILE_WARNING_BYTES = 25 * 1024 * 1024;

export interface SizeCheck {
  ok: boolean;
  /** Set when the file is accepted but large enough to deserve a warning. */
  warning?: string;
  /** Set when the file is rejected, so the UI can map it to a message. */
  code?: "FILE_TOO_LARGE" | "TOTAL_TOO_LARGE";
}

export function checkFileSize(size: number): SizeCheck {
  if (size > MAX_FILE_BYTES) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
    };
  }
  if (size >= LARGE_FILE_WARNING_BYTES) {
    return {
      ok: true,
      warning:
        "This file is large — processing happens on your device and may be slow. Close other tabs if you can.",
    };
  }
  return { ok: true };
}

export function checkTotalSize(sizes: number[]): SizeCheck {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (total > MAX_TOTAL_BYTES) {
    return {
      ok: false,
      code: "TOTAL_TOO_LARGE",
    };
  }
  return { ok: true };
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // `%PDF-`

/**
 * True when the `%PDF-` marker appears anywhere in the first 1 KB.
 * Per ISO 32000 the marker may sit anywhere within the first 1,024 bytes,
 * so a strict offset-0 check would reject some valid PDFs.
 */
export function hasPdfMagic(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, Math.min(bytes.length, 1024));
  outer: for (let i = 0; i + PDF_MAGIC.length <= head.length; i++) {
    for (let j = 0; j < PDF_MAGIC.length; j++) {
      if (head[i + j] !== PDF_MAGIC[j]) continue outer;
    }
    return true;
  }
  return false;
}

/**
 * Run the pre-parse gates for one file's bytes. Throws a {@link PdfError}
 * with code `FILE_TOO_LARGE` or `NOT_A_PDF` on failure.
 */
export function validatePdfBytes(bytes: Uint8Array, size?: number): void {
  const byteLength = size ?? bytes.byteLength;
  if (byteLength > MAX_FILE_BYTES) {
    throw new PdfError(
      "FILE_TOO_LARGE",
      "This file is larger than 50 MB. Use a desktop tool such as PDFsam or Stirling PDF for larger files.",
    );
  }
  if (!hasPdfMagic(bytes)) {
    throw new PdfError(
      "NOT_A_PDF",
      "This file does not look like a PDF. Check that you selected a PDF file.",
    );
  }
}
