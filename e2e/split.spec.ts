/**
 * Split flows — AC-3, AC-4, AC-5, FR-B1/B2/B4/B5/B6.
 * Every multi-file split is delivered as a single ZIP download; entries
 * are re-opened and their page counts asserted.
 */
import { expect, test } from "@playwright/test";
import {
  runJobAndDownload,
  downloadBytes,
  expectFileListed,
  gotoTool,
  pdfPageCount,
  pdfPageTexts,
  unzipEntries,
  uploadFiles,
} from "./helpers.js";

async function splitZip(
  page: Parameters<typeof runJobAndDownload>[0],
): Promise<Map<string, Uint8Array>> {
  const download = await runJobAndDownload(
    page,
    "Split PDF",
    "Your split files are ready",
    "Download ZIP",
  );
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const bytes = await downloadBytes(download);
  expect(bytes.length).toBeGreaterThan(0);
  return unzipEntries(bytes);
}

async function zipPageCounts(
  entries: Map<string, Uint8Array>,
): Promise<[string, number][]> {
  const result: [string, number][] = [];
  for (const [name, bytes] of [...entries.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    result.push([name, await pdfPageCount(bytes)]);
  }
  return result;
}

test.describe("split", () => {
  test("AC-3: split a 10-page PDF by ranges 1-3, 4-6, 7-10 (FR-B1/B6)", async ({
    page,
  }) => {
    await gotoTool(page, "split");
    await uploadFiles(page, "ten-page.pdf");
    await expectFileListed(page, "ten-page.pdf", 10);
    await test.step("define three ranges", async () => {
      await page.getByLabel("Range 1").fill("1-3");
      await page.getByRole("button", { name: "Add range" }).click();
      await page.getByLabel("Range 2").fill("4-6");
      await page.getByRole("button", { name: "Add range" }).click();
      await page.getByLabel("Range 3").fill("7-10");
    });
    const entries = await splitZip(page);
    expect(await zipPageCounts(entries)).toEqual([
      ["ten-page-p1-3.pdf", 3],
      ["ten-page-p4-6.pdf", 3],
      ["ten-page-p7-10.pdf", 4],
    ]);
    const first = entries.get("ten-page-p1-3.pdf");
    expect(first).toBeDefined();
    expect(await pdfPageTexts(first!)).toEqual([
      "Page E-1",
      "Page E-2",
      "Page E-3",
    ]);
  });

  test("AC-4: one PDF per page delivers a ZIP of 5 single-page PDFs (FR-B3)", async ({
    page,
  }) => {
    await gotoTool(page, "split");
    await uploadFiles(page, "five-page.pdf");
    await expectFileListed(page, "five-page.pdf", 5);
    await page.getByRole("tab", { name: "One file per page" }).click();
    // The worker returns one output per page; the UI zips multi-output
    // results, so the panel honestly reports 5 files and a "Download ZIP"
    // button, and the download is named five-page-split.zip.
    const download = await runJobAndDownload(
      page,
      "Split PDF",
      "Your split files are ready",
      /^Download ZIP$/,
    );
    expect(download.suggestedFilename()).toBe("five-page-split.zip");
    const bytes = await downloadBytes(download);
    expect(bytes.length).toBeGreaterThan(0);
    const entries = unzipEntries(bytes);
    expect(await zipPageCounts(entries)).toEqual([
      ["five-page-p1.pdf", 1],
      ["five-page-p2.pdf", 1],
      ["five-page-p3.pdf", 1],
      ["five-page-p4.pdf", 1],
      ["five-page-p5.pdf", 1],
    ]);
    const third = entries.get("five-page-p3.pdf");
    expect(third).toBeDefined();
    expect(await pdfPageTexts(third!)).toEqual(["Page C-3"]);
  });

  test("FR-B2: extract visually selected pages into a single PDF", async ({
    page,
  }) => {
    await gotoTool(page, "split");
    await uploadFiles(page, "five-page.pdf");
    await expectFileListed(page, "five-page.pdf", 5);
    await page.getByRole("tab", { name: "Extract selection" }).click();
    await test.step("select pages 2 and 4 in the grid", async () => {
      await page.getByRole("button", { name: "Page 2", exact: true }).click();
      await page
        .getByRole("button", { name: "Page 4", exact: true })
        .click({ modifiers: ["Control"] });
      await expect(page.getByText("2 pages", { exact: true })).toBeVisible();
    });
    const download = await runJobAndDownload(
      page,
      "Split PDF",
      "Your split files are ready",
      /^Download$/,
    );
    expect(download.suggestedFilename()).toBe("five-page-p2-4.pdf");
    const bytes = await downloadBytes(download);
    expect(await pdfPageCount(bytes)).toBe(2);
    expect(await pdfPageTexts(bytes)).toEqual(["Page C-2", "Page C-4"]);
  });

  test("AC-5: split every 2 pages of a 5-page file into 3 files (FR-B4)", async ({
    page,
  }) => {
    await gotoTool(page, "split");
    await uploadFiles(page, "five-page.pdf");
    await expectFileListed(page, "five-page.pdf", 5);
    await page.getByRole("tab", { name: "Every N pages" }).click();
    await page.getByLabel("Pages per file").fill("2");
    const entries = await splitZip(page);
    expect(await zipPageCounts(entries)).toEqual([
      ["five-page-p1-2.pdf", 2],
      ["five-page-p3-4.pdf", 2],
      ["five-page-p5-5.pdf", 1],
    ]);
  });

  test("FR-B5: split at pages 2 and 4 into 3 segments", async ({ page }) => {
    await gotoTool(page, "split");
    await uploadFiles(page, "five-page.pdf");
    await expectFileListed(page, "five-page.pdf", 5);
    await page.getByRole("tab", { name: "Split at pages" }).click();
    await page.getByLabel("Split at these pages").fill("2, 4");
    const entries = await splitZip(page);
    // "Split at page N" starts a new segment AT page N (doc 03 §4):
    // at 2 and 4 of 5 pages yields [1], [2-3], [4-5].
    expect(await zipPageCounts(entries)).toEqual([
      ["five-page-p1-1.pdf", 1],
      ["five-page-p2-3.pdf", 2],
      ["five-page-p4-5.pdf", 2],
    ]);
  });

  test("invalid every-N value shows an error and blocks the split", async ({
    page,
  }) => {
    await gotoTool(page, "split");
    await uploadFiles(page, "five-page.pdf");
    await expectFileListed(page, "five-page.pdf", 5);
    await page.getByRole("tab", { name: "Every N pages" }).click();
    await page.getByLabel("Pages per file").fill("0");
    await expect(page.getByText("Enter a number of 1 or more.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Split PDF" }),
    ).toBeDisabled();
  });
});
