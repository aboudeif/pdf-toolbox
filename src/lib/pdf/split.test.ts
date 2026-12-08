// @vitest-environment node
import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { makeFivePagePdf, makePdf } from "../../test/fixtures/generate";
import { makeSourceFile } from "../../test/fixtures/helpers";
import { extractPageTexts } from "../../test/fixtures/pdf-text";
import { splitPdf } from "./split";
import type { SplitJob } from "./types";

async function pageCount(bytes: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc.getPageCount();
}

describe("splitPdf", () => {
  it("AC-3: splits a 10-page PDF by ranges into 3, 3, and 4 pages", async () => {
    const pages = Array.from({ length: 10 }, (_, i) => ({
      text: `Page ${i + 1}`,
    }));
    const ten = makeSourceFile(await makePdf(pages), "report.pdf", 10);
    const job: SplitJob = {
      fileId: ten.id,
      mode: "ranges",
      ranges: ["1-3", "4-6", "7-10"],
    };
    const result = await splitPdf(job, ten);
    expect(result.outputs.map((o) => o.name)).toEqual([
      "report-p1-3.pdf",
      "report-p4-6.pdf",
      "report-p7-10.pdf",
    ]);
    expect(result.beforeBytes).toBe(ten.size);
    for (const [i, expected] of [3, 3, 4].entries()) {
      expect(await pageCount(result.outputs[i].bytes)).toBe(expected);
    }
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual([
      "Page 1",
      "Page 2",
      "Page 3",
    ]);
    expect(await extractPageTexts(result.outputs[2].bytes)).toEqual([
      "Page 7",
      "Page 8",
      "Page 9",
      "Page 10",
    ]);
  });

  it("extracts selected pages into a single PDF", async () => {
    const five = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    const result = await splitPdf(
      { fileId: five.id, mode: "extract", pages: [3, 1] },
      five,
    );
    expect(result.outputs).toHaveLength(1);
    expect(result.outputs[0].name).toBe("five-p2-4.pdf");
    expect(await pageCount(result.outputs[0].bytes)).toBe(2);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual([
      "Page C-2",
      "Page C-4",
    ]);
  });

  it("AC-4 shape: one PDF per page, correctly named", async () => {
    const five = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    const result = await splitPdf({ fileId: five.id, mode: "perPage" }, five);
    expect(result.outputs.map((o) => o.name)).toEqual([
      "five-p1.pdf",
      "five-p2.pdf",
      "five-p3.pdf",
      "five-p4.pdf",
      "five-p5.pdf",
    ]);
    for (const output of result.outputs) {
      expect(await pageCount(output.bytes)).toBe(1);
    }
  });

  it("AC-5: splits every 2 pages into chunks of 2, 2, 1", async () => {
    const five = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    const result = await splitPdf(
      { fileId: five.id, mode: "everyN", n: 2 },
      five,
    );
    expect(result.outputs.map((o) => o.name)).toEqual([
      "five-p1-2.pdf",
      "five-p3-4.pdf",
      "five-p5-5.pdf",
    ]);
    expect(await pageCount(result.outputs[0].bytes)).toBe(2);
    expect(await pageCount(result.outputs[1].bytes)).toBe(2);
    expect(await pageCount(result.outputs[2].bytes)).toBe(1);
  });

  it("splits at given page numbers into segments", async () => {
    const five = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    const result = await splitPdf(
      { fileId: five.id, mode: "atPages", at: [3] },
      five,
    );
    expect(result.outputs.map((o) => o.name)).toEqual([
      "five-p1-2.pdf",
      "five-p3-5.pdf",
    ]);
    expect(await pageCount(result.outputs[0].bytes)).toBe(2);
    expect(await pageCount(result.outputs[1].bytes)).toBe(3);
  });

  it("rejects out-of-range ranges and bad modes input", async () => {
    const five = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    await expect(
      splitPdf({ fileId: five.id, mode: "ranges", ranges: ["1-99"] }, five),
    ).rejects.toThrow(/range\.outOfRange/);
    await expect(
      splitPdf({ fileId: five.id, mode: "ranges", ranges: [] }, five),
    ).rejects.toThrow(/no ranges/);
    await expect(
      splitPdf({ fileId: five.id, mode: "everyN", n: 0 }, five),
    ).rejects.toThrow(/whole number/);
    await expect(
      splitPdf({ fileId: five.id, mode: "atPages", at: [1] }, five),
    ).rejects.toThrow(/between 2 and 5/);
    await expect(
      splitPdf({ fileId: five.id, mode: "atPages", at: [6] }, five),
    ).rejects.toThrow(/between 2 and 5/);
    await expect(
      splitPdf({ fileId: five.id, mode: "extract", pages: [9] }, five),
    ).rejects.toThrow(/out of range/);
    await expect(
      splitPdf({ fileId: five.id, mode: "extract", pages: [] }, five),
    ).rejects.toThrow(/no pages were selected/);
  });

  it("FR-D5: drops grid-deleted pages from every split mode", async () => {
    const five = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    const edits = new Map([
      [`${five.id}:1`, { deleted: true, rotate: 0 as const }],
    ]);
    // Ranges: 1-3 loses page 2, keeps the name span of the kept pages.
    const ranges = await splitPdf(
      { fileId: five.id, mode: "ranges", ranges: ["1-3"], pageEdits: edits },
      five,
    );
    expect(await pageCount(ranges.outputs[0].bytes)).toBe(2);
    expect(await extractPageTexts(ranges.outputs[0].bytes)).toEqual([
      "Page C-1",
      "Page C-3",
    ]);
    // perPage: no output file for the deleted page.
    const perPage = await splitPdf(
      { fileId: five.id, mode: "perPage", pageEdits: edits },
      five,
    );
    expect(perPage.outputs.map((o) => o.name)).toEqual([
      "five-p1.pdf",
      "five-p3.pdf",
      "five-p4.pdf",
      "five-p5.pdf",
    ]);
    // A range selecting only deleted pages fails loudly.
    await expect(
      splitPdf(
        { fileId: five.id, mode: "ranges", ranges: ["2"], pageEdits: edits },
        five,
      ),
    ).rejects.toThrow(/selects no pages/);
  });

  it("FR-D5: applies grid rotations to split output pages", async () => {
    const five = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    const edits = new Map([
      [`${five.id}:1`, { deleted: false, rotate: 90 as const }],
    ]);
    const result = await splitPdf(
      { fileId: five.id, mode: "ranges", ranges: ["1-3"], pageEdits: edits },
      five,
    );
    const out = await PDFDocument.load(result.outputs[0].bytes, {
      updateMetadata: false,
    });
    expect(out.getPage(0).getRotation().angle).toBe(0);
    expect(out.getPage(1).getRotation().angle).toBe(90);
    expect(out.getPage(2).getRotation().angle).toBe(0);
  });
});
