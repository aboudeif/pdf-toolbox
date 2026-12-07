// @vitest-environment node
import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import {
  makeFivePagePdf,
  makeOnePagePdf,
  makePdf,
  makeTwoPagePdf,
} from "../../test/fixtures/generate";
import { makeSourceFile, readBinaryFixture } from "../../test/fixtures/helpers";
import { extractPageTexts } from "../../test/fixtures/pdf-text";
import { mergePdfs } from "./merge";
import { pageEditKey } from "./types";
import type { MergeJob, SourceFile } from "./types";

async function loadForVerification(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { updateMetadata: false });
}

describe("mergePdfs", () => {
  it("AC-1: merges 3 pages + 2 pages into one 5-page PDF in order, text intact", async () => {
    const a = makeSourceFile(
      await makePdf([{ text: "Page A-1" }, { text: "Page A-2" }]),
      "a.pdf",
      2,
    );
    const b = makeSourceFile(
      await makePdf([
        { text: "Page B-1" },
        { text: "Page B-2" },
        { text: "Page B-3" },
      ]),
      "b.pdf",
      3,
    );
    const job: MergeJob = {
      files: [
        { fileId: a.id, range: "" },
        { fileId: b.id, range: "" },
      ],
      pageEdits: new Map(),
      outputName: "a-merged.pdf",
    };
    const result = await mergePdfs(job, [a, b]);
    expect(result.outputs).toHaveLength(1);
    expect(result.outputs[0].name).toBe("a-merged.pdf");
    expect(result.beforeBytes).toBe(a.size + b.size);
    expect(result.afterBytes).toBe(result.outputs[0].bytes.length);
    const doc = await loadForVerification(result.outputs[0].bytes);
    expect(doc.getPageCount()).toBe(5);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual([
      "Page A-1",
      "Page A-2",
      "Page B-1",
      "Page B-2",
      "Page B-3",
    ]);
  });

  it("keeps each page’s own size and orientation", async () => {
    const a = makeSourceFile(
      await makePdf([{ text: "Tall", width: 612, height: 792 }]),
      "a.pdf",
      1,
    );
    const b = makeSourceFile(
      await makePdf([{ text: "Wide", width: 842, height: 595 }]),
      "b.pdf",
      1,
    );
    const result = await mergePdfs(
      {
        files: [
          { fileId: a.id, range: "" },
          { fileId: b.id, range: "" },
        ],
        pageEdits: new Map(),
        outputName: "merged.pdf",
      },
      [a, b],
    );
    const doc = await loadForVerification(result.outputs[0].bytes);
    expect(doc.getPage(0).getWidth()).toBe(612);
    expect(doc.getPage(0).getHeight()).toBe(792);
    expect(doc.getPage(1).getWidth()).toBe(842);
    expect(doc.getPage(1).getHeight()).toBe(595);
  });

  it("AC-2: merges only the pages a per-file range selects", async () => {
    const five = makeSourceFile(await makeFivePagePdf(), "five.pdf", 5);
    const result = await mergePdfs(
      {
        files: [{ fileId: five.id, range: "2-3" }],
        pageEdits: new Map(),
        outputName: "merged.pdf",
      },
      [five],
    );
    const doc = await loadForVerification(result.outputs[0].bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual([
      "Page C-2",
      "Page C-3",
    ]);
  });

  it("AC-8: rotation and deletion edits are reflected in the output", async () => {
    const two = makeSourceFile(await makeTwoPagePdf(), "two.pdf", 2);
    const one = makeSourceFile(await makeOnePagePdf(), "one.pdf", 1);
    const pageEdits = new Map([
      [pageEditKey(two.id, 0), { rotate: 90 as const, deleted: false }],
      [pageEditKey(two.id, 1), { rotate: 0 as const, deleted: true }],
    ]);
    const result = await mergePdfs(
      {
        files: [
          { fileId: two.id, range: "" },
          { fileId: one.id, range: "" },
        ],
        pageEdits,
        outputName: "merged.pdf",
      },
      [two, one],
    );
    const doc = await loadForVerification(result.outputs[0].bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getRotation().angle).toBe(90);
    expect(await extractPageTexts(result.outputs[0].bytes)).toEqual([
      "Page A-1",
      "Page B-1",
    ]);
  });

  it("reports progress per file", async () => {
    const two = makeSourceFile(await makeTwoPagePdf(), "two.pdf", 2);
    const stages: string[] = [];
    await mergePdfs(
      {
        files: [{ fileId: two.id, range: "" }],
        pageEdits: new Map(),
        outputName: "merged.pdf",
      },
      [two],
      (p) => stages.push(`${p.stage}:${p.done}/${p.total}`),
    );
    expect(stages).toContain("building:2/2");
    expect(stages[stages.length - 1]).toBe("done:2/2");
  });

  it("rejects an empty file list and an unknown file id", async () => {
    await expect(
      mergePdfs({ files: [], pageEdits: new Map(), outputName: "m.pdf" }, []),
    ).rejects.toThrow(/no files/);
    const two = makeSourceFile(await makeTwoPagePdf(), "two.pdf", 2);
    await expect(
      mergePdfs(
        {
          files: [{ fileId: "missing", range: "" }],
          pageEdits: new Map(),
          outputName: "m.pdf",
        },
        [two],
      ),
    ).rejects.toThrow(/not found/);
  });

  it("rejects an invalid range before merging", async () => {
    const two = makeSourceFile(await makeTwoPagePdf(), "two.pdf", 2);
    await expect(
      mergePdfs(
        {
          files: [{ fileId: two.id, range: "5-2" }],
          pageEdits: new Map(),
          outputName: "m.pdf",
        },
        [two],
      ),
    ).rejects.toThrow(/Invalid page range/);
  });

  it("merges an encrypted file when its password is supplied", async () => {
    const enc = makeSourceFile(
      readBinaryFixture("encrypted.pdf"),
      "enc.pdf",
      1,
      {
        encrypted: true,
        password: "test123",
      },
    );
    const one = makeSourceFile(await makeOnePagePdf(), "one.pdf", 1);
    const result = await mergePdfs(
      {
        files: [
          { fileId: enc.id, range: "" },
          { fileId: one.id, range: "" },
        ],
        pageEdits: new Map(),
        outputName: "merged.pdf",
      },
      [enc, one],
    );
    const doc = await loadForVerification(result.outputs[0].bytes);
    expect(doc.getPageCount()).toBe(2);
  });

  it("rejects an encrypted file without a password with a typed error", async () => {
    const enc: SourceFile = makeSourceFile(
      readBinaryFixture("encrypted.pdf"),
      "enc.pdf",
      1,
      {
        encrypted: true,
      },
    );
    await expect(
      mergePdfs(
        {
          files: [{ fileId: enc.id, range: "" }],
          pageEdits: new Map(),
          outputName: "m.pdf",
        },
        [enc],
      ),
    ).rejects.toMatchObject({ code: "ENCRYPTED_NO_PASSWORD" });
  });
});
