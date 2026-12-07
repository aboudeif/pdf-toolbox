// @vitest-environment node
import { describe, expect, it } from "vitest";

import { makeTwoPagePdf } from "../../test/fixtures/generate";
import { readBinaryFixture } from "../../test/fixtures/helpers";
import { PdfError } from "./errors";
import { loadFileInfo, loadPdfDocument } from "./load";

describe("loadFileInfo", () => {
  it("describes a plain generated PDF", async () => {
    const bytes = await makeTwoPagePdf();
    const info = await loadFileInfo(bytes);
    expect(info.pageCount).toBe(2);
    expect(info.encrypted).toBe(false);
    expect(info.hasForm).toBe(false);
    expect(info.hasOutline).toBe(false);
  });

  it("reads metadata from a real-world-style export", async () => {
    const info = await loadFileInfo(readBinaryFixture("real-world-export.pdf"));
    expect(info.pageCount).toBe(4);
    expect(info.metadata.title).toBe("Quarterly Report — Example Export");
    expect(info.metadata.author).toBe("Example Author");
  });

  it("reports a rotated fixture without failing", async () => {
    const info = await loadFileInfo(readBinaryFixture("rotated.pdf"));
    expect(info.pageCount).toBe(2);
  });

  it("throws ENCRYPTED_NO_PASSWORD without a password", async () => {
    const bytes = readBinaryFixture("encrypted.pdf");
    await expect(loadFileInfo(bytes)).rejects.toMatchObject({
      code: "ENCRYPTED_NO_PASSWORD",
    } satisfies Partial<PdfError>);
  });

  it("throws WRONG_PASSWORD for a wrong password", async () => {
    const bytes = readBinaryFixture("encrypted.pdf");
    await expect(
      loadFileInfo(bytes, { password: "nope" }),
    ).rejects.toMatchObject({
      code: "WRONG_PASSWORD",
    } satisfies Partial<PdfError>);
  });

  it("opens an encrypted PDF with the correct password", async () => {
    const bytes = readBinaryFixture("encrypted.pdf");
    const info = await loadFileInfo(bytes, { password: "test123" });
    expect(info.pageCount).toBe(1);
    expect(info.encrypted).toBe(false);
  });

  it("throws CORRUPT_PDF for a malformed file", async () => {
    const bytes = readBinaryFixture("malformed.pdf");
    await expect(loadFileInfo(bytes)).rejects.toMatchObject({
      code: "CORRUPT_PDF",
    } satisfies Partial<PdfError>);
  });

  it("throws CORRUPT_PDF for garbage bytes", async () => {
    await expect(
      loadFileInfo(new Uint8Array([1, 2, 3, 4])),
    ).rejects.toMatchObject({
      code: "CORRUPT_PDF",
    } satisfies Partial<PdfError>);
  });
});

describe("loadPdfDocument", () => {
  it("loads a document whose page count can be read", async () => {
    const bytes = await makeTwoPagePdf();
    const doc = await loadPdfDocument(bytes);
    expect(doc.getPageCount()).toBe(2);
  });
});
