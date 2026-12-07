import { describe, expect, it } from "vitest";
import {
  checkFileSize,
  hasPdfMagicBytes,
  isLargeFile,
  LARGE_FILE_WARNING_BYTES,
  MAX_FILE_BYTES,
} from "../../features/files/validate";

function bytesFromText(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe("hasPdfMagicBytes", () => {
  it("accepts %PDF- at offset 0", () => {
    expect(hasPdfMagicBytes(bytesFromText("%PDF-1.7\n"))).toBe(true);
  });

  it("accepts %PDF- anywhere within the first 1 KB", () => {
    const head = new Uint8Array(1024);
    head.set(bytesFromText("%PDF-"), 500);
    expect(hasPdfMagicBytes(head)).toBe(true);
  });

  it("rejects content without the marker", () => {
    expect(hasPdfMagicBytes(bytesFromText("MZ\x90\x00not a pdf"))).toBe(false);
  });

  it("rejects a truncated header", () => {
    expect(hasPdfMagicBytes(bytesFromText("%PD"))).toBe(false);
  });

  it("rejects an empty head", () => {
    expect(hasPdfMagicBytes(new Uint8Array(0))).toBe(false);
  });
});

describe("checkFileSize", () => {
  it("accepts a small file", () => {
    expect(checkFileSize(1024, 0)).toBeNull();
  });

  it("rejects a file over 50 MB", () => {
    expect(checkFileSize(MAX_FILE_BYTES + 1, 0)).toBe("FILE_TOO_LARGE");
  });

  it("accepts exactly 50 MB", () => {
    expect(checkFileSize(MAX_FILE_BYTES, 0)).toBeNull();
  });

  it("rejects a file that would pass the 100 MB total", () => {
    expect(checkFileSize(10 * 1024 * 1024, 95 * 1024 * 1024)).toBe(
      "TOTAL_TOO_LARGE",
    );
  });

  it("accepts files that land exactly on the 100 MB total", () => {
    expect(checkFileSize(40 * 1024 * 1024, 60 * 1024 * 1024)).toBeNull();
  });
});

describe("isLargeFile", () => {
  it("warns at 25 MB and above", () => {
    expect(isLargeFile(LARGE_FILE_WARNING_BYTES)).toBe(true);
    expect(isLargeFile(30 * 1024 * 1024)).toBe(true);
  });

  it("does not warn below 25 MB", () => {
    expect(isLargeFile(24 * 1024 * 1024)).toBe(false);
  });
});
