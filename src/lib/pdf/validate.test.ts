// @vitest-environment node
import { describe, expect, it } from "vitest";

import { PdfError } from "./errors";
import {
  LARGE_FILE_WARNING_BYTES,
  MAX_FILE_BYTES,
  MAX_TOTAL_BYTES,
  checkFileSize,
  checkTotalSize,
  hasPdfMagic,
  validatePdfBytes,
} from "./validate";

describe("checkFileSize", () => {
  it("accepts small files without a warning", () => {
    expect(checkFileSize(1024)).toEqual({ ok: true });
  });

  it("warns at 25 MB and still accepts the file", () => {
    const result = checkFileSize(LARGE_FILE_WARNING_BYTES);
    expect(result.ok).toBe(true);
    expect(result.warning).toMatch(/large/);
    expect(checkFileSize(30 * 1024 * 1024).warning).toBeDefined();
  });

  it("accepts exactly 50 MB and rejects anything larger", () => {
    expect(checkFileSize(MAX_FILE_BYTES).ok).toBe(true);
    const result = checkFileSize(MAX_FILE_BYTES + 1);
    expect(result).toEqual({ ok: false, code: "FILE_TOO_LARGE" });
  });
});

describe("checkTotalSize", () => {
  it("accepts totals up to 100 MB", () => {
    expect(checkTotalSize([60 * 1024 * 1024, 40 * 1024 * 1024]).ok).toBe(true);
    expect(checkTotalSize([MAX_TOTAL_BYTES]).ok).toBe(true);
  });

  it("rejects totals over 100 MB", () => {
    expect(checkTotalSize([60 * 1024 * 1024, 50 * 1024 * 1024])).toEqual({
      ok: false,
      code: "TOTAL_TOO_LARGE",
    });
  });
});

describe("hasPdfMagic", () => {
  it("finds %PDF- at offset 0 and later in the first kilobyte", () => {
    expect(hasPdfMagic(new TextEncoder().encode("%PDF-1.7\n..."))).toBe(true);
    const padded = new Uint8Array(1024);
    padded.set(new TextEncoder().encode("%PDF-"), 500);
    expect(hasPdfMagic(padded)).toBe(true);
  });

  it("rejects files without the marker, and markers past 1 KB", () => {
    expect(hasPdfMagic(new TextEncoder().encode("not a pdf"))).toBe(false);
    expect(hasPdfMagic(new Uint8Array(0))).toBe(false);
    const late = new Uint8Array(2048);
    late.set(new TextEncoder().encode("%PDF-"), 1500);
    expect(hasPdfMagic(late)).toBe(false);
  });
});

describe("validatePdfBytes", () => {
  it("throws NOT_A_PDF for non-PDF bytes", () => {
    expect(() =>
      validatePdfBytes(new TextEncoder().encode("MZ executable")),
    ).toThrowError(PdfError);
    try {
      validatePdfBytes(new TextEncoder().encode("MZ executable"));
    } catch (error) {
      expect((error as PdfError).code).toBe("NOT_A_PDF");
    }
  });

  it("throws FILE_TOO_LARGE before checking the magic bytes", () => {
    expect(() =>
      validatePdfBytes(new Uint8Array(0), MAX_FILE_BYTES + 1),
    ).toThrowError(PdfError);
    try {
      validatePdfBytes(new Uint8Array(0), MAX_FILE_BYTES + 1);
    } catch (error) {
      expect((error as PdfError).code).toBe("FILE_TOO_LARGE");
    }
  });
});
