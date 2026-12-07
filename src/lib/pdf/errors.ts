/**
 * Typed errors for the PDF engine. The `code` is the stable contract the UI
 * maps to localised messages; `message` is an English fallback only.
 */

export type PdfErrorCode =
  | "NOT_A_PDF"
  | "FILE_TOO_LARGE"
  | "TOTAL_TOO_LARGE"
  | "ENCRYPTED_NO_PASSWORD"
  | "WRONG_PASSWORD"
  | "CORRUPT_PDF";

export class PdfError extends Error {
  readonly code: PdfErrorCode;

  constructor(code: PdfErrorCode, message: string) {
    super(message);
    this.name = "PdfError";
    this.code = code;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown PDF error";
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "";
}

/**
 * Map a pdf-lib load failure to a {@link PdfError}.
 *
 * @param error - the thrown value from `PDFDocument.load()`
 * @param hadPassword - true when a password was supplied for this load, so an
 *   encryption failure means the password was wrong rather than missing
 */
export function mapLoadError(error: unknown, hadPassword: boolean): PdfError {
  if (error instanceof PdfError) return error;
  const message = errorMessage(error);
  const name = errorName(error);
  if (name === "EncryptedPDFError" || /is encrypted/i.test(message)) {
    return hadPassword
      ? new PdfError(
          "WRONG_PASSWORD",
          "The password supplied for this PDF is incorrect.",
        )
      : new PdfError(
          "ENCRYPTED_NO_PASSWORD",
          "This PDF is password-protected. Enter its password to open it.",
        );
  }
  if (/password incorrect/i.test(message)) {
    return new PdfError(
      "WRONG_PASSWORD",
      "The password supplied for this PDF is incorrect.",
    );
  }
  return new PdfError(
    "CORRUPT_PDF",
    `This file could not be read as a PDF. (${message})`,
  );
}
