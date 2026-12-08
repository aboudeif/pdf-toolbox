/**
 * Centralized configuration (Master Instructions §6.2/§6.3): the single
 * authoritative source for file-size limits, the PDF magic bytes, and
 * byte units.
 *
 * Every module that enforces a size cap or scans for the `%PDF-` marker
 * imports these values instead of defining its own copy — two copies of
 * the same limit can (and did) drift apart. Units are explicit: sizes
 * are bytes, built from kibibytes, so `50 * 1024 * 1024` never appears
 * unexplained in business logic.
 *
 * Pure data and constants only — no imports, no side effects — so any
 * module (UI, engine, worker, tests) can import this file freely.
 */

/** One kibibyte in bytes. File sizes use binary units throughout. */
export const BYTES_PER_KIB = 1024;

/** Maximum size of a single file: 50 MiB (doc 02 FR-E2). */
export const MAX_FILE_BYTES = 50 * BYTES_PER_KIB * BYTES_PER_KIB;

/** Maximum combined size of all files in one operation: 100 MiB (FR-E2). */
export const MAX_TOTAL_BYTES = 100 * BYTES_PER_KIB * BYTES_PER_KIB;

/**
 * Warn once a file reaches this size (25 MiB). The documented warning band
 * is 25–30 MiB; the lower bound is used so the warning always appears in
 * time.
 */
export const LARGE_FILE_WARNING_BYTES = 25 * BYTES_PER_KIB * BYTES_PER_KIB;

/**
 * The `%PDF-` magic bytes. Per ISO 32000 the marker may sit anywhere
 * within the first 1 KiB of the file, not only at offset 0.
 */
export const PDF_MAGIC_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

/** How many leading bytes are scanned for the `%PDF-` marker: 1 KiB. */
export const MAGIC_SCAN_BYTES = 1024;
