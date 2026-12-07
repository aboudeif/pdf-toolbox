/**
 * Loading documents with @cantoo/pdf-lib, including the encryption probe.
 *
 * Encryption probe (FR-E3): load with `ignoreEncryption: true` and read
 * `doc.isEncrypted`. The probe document is used ONLY to answer "is this
 * encrypted?" — it is never a merge/split/compress path, because
 * `ignoreEncryption` does not decrypt and copying from it produces
 * blank/garbled pages. Encrypted files are re-loaded with the real password.
 *
 * Verification loads always use `{ updateMetadata: false }` so merely
 * opening a file does not rewrite its Producer / dates in memory.
 */

import { PDFDocument, PDFName } from "@cantoo/pdf-lib";

import { mapLoadError, PdfError } from "./errors";
import { readMetadata } from "./metadata";
import type { PdfMetadata } from "./types";

export interface LoadedFileInfo {
  pageCount: number;
  encrypted: boolean;
  hasForm: boolean;
  hasOutline: boolean;
  metadata: PdfMetadata;
}

export interface LoadOptions {
  password?: string;
}

/**
 * Load a document for processing. Handles the encrypted cases:
 * no password → `ENCRYPTED_NO_PASSWORD`, wrong password → `WRONG_PASSWORD`,
 * anything else unparseable → `CORRUPT_PDF`.
 */
export async function loadPdfDocument(
  bytes: Uint8Array,
  opts: LoadOptions = {},
): Promise<PDFDocument> {
  const password = opts.password;
  let probe: PDFDocument;
  try {
    probe = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
  } catch (error) {
    throw mapLoadError(error, Boolean(password));
  }
  if (!probe.isEncrypted) {
    // Validity check: the fork's truncated-PDF recovery can return a
    // document for a structurally broken file (valid header, garbage body)
    // that only fails when the page tree is touched. Fail here, typed.
    try {
      probe.getPageCount();
    } catch (error) {
      throw mapLoadError(error, false);
    }
    return probe;
  }
  if (!password) {
    throw new PdfError(
      "ENCRYPTED_NO_PASSWORD",
      "This PDF is password-protected. Enter its password to open it.",
    );
  }
  try {
    const doc = await PDFDocument.load(bytes, {
      password,
      updateMetadata: false,
    });
    doc.getPageCount();
    return doc;
  } catch (error) {
    throw mapLoadError(error, true);
  }
}

/**
 * Load a document just far enough to describe it (page count, encryption,
 * form/outline presence, metadata) without keeping the document around.
 */
export async function loadFileInfo(
  bytes: Uint8Array,
  opts: LoadOptions = {},
): Promise<LoadedFileInfo> {
  const doc = await loadPdfDocument(bytes, opts);
  try {
    return {
      pageCount: doc.getPageCount(),
      encrypted: doc.isEncrypted,
      hasForm: doc.catalog.lookup(PDFName.of("AcroForm")) !== undefined,
      hasOutline: doc.catalog.lookup(PDFName.of("Outlines")) !== undefined,
      metadata: readMetadata(doc),
    };
  } catch (error) {
    throw mapLoadError(error, Boolean(opts.password));
  }
}
