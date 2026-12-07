/**
 * Merge flows — AC-1, AC-2, AC-8, AC-13 and FR-A2/A3/A5.
 */
import { expect, test } from "@playwright/test";
import {
  binaryFixturePath,
  runJobAndDownload,
  downloadBytes,
  expectFileListed,
  gotoTool,
  makePdfBytes,
  pdfPageCount,
  pdfPageRotations,
  pdfPageTexts,
  uploadBuffer,
  uploadFiles,
} from "./helpers.js";

test.describe("merge", () => {
  test("AC-1: merge a 3-page and a 2-page PDF into one 5-page PDF (AC-1)", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await test.step("upload both files", async () => {
      await uploadFiles(page, "three-page.pdf", "two-page.pdf");
      await expectFileListed(page, "three-page.pdf", 3);
      await expectFileListed(page, "two-page.pdf", 2);
    });
    await test.step("merge and download with the default name", async () => {
      const download = await runJobAndDownload(
        page,
        "Merge PDFs",
        "Your merged PDF is ready",
        /Download — /,
      );
      expect(download.suggestedFilename()).toBe("three-page-merged.pdf");
      const bytes = await downloadBytes(download);
      expect(bytes.length).toBeGreaterThan(0);
      expect(await pdfPageCount(bytes)).toBe(5);
      expect(await pdfPageTexts(bytes)).toEqual([
        "Page D-1",
        "Page D-2",
        "Page D-3",
        "Page A-1",
        "Page A-2",
      ]);
    });
  });

  test("AC-2: merge with a per-file range keeps only those pages (AC-2)", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await uploadFiles(page, "five-page.pdf");
    await expectFileListed(page, "five-page.pdf", 5);
    await test.step("restrict the file to pages 2-3", async () => {
      await page.getByLabel("Pages to include").fill("2-3");
    });
    const download = await runJobAndDownload(
      page,
      "Merge PDFs",
      "Your merged PDF is ready",
      /Download — /,
    );
    expect(download.suggestedFilename()).toBe("five-page-merged.pdf");
    const bytes = await downloadBytes(download);
    expect(await pdfPageCount(bytes)).toBe(2);
    expect(await pdfPageTexts(bytes)).toEqual(["Page C-2", "Page C-3"]);
  });

  test("invalid page range shows an error and blocks the merge (FR-A3)", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await uploadFiles(page, "five-page.pdf");
    await expectFileListed(page, "five-page.pdf", 5);
    await test.step("reversed range is rejected live", async () => {
      await page.getByLabel("Pages to include").fill("5-2");
      await expect(page.getByRole("alert")).toContainText("Invalid range:");
      await expect(
        page.getByRole("button", { name: "Merge PDFs" }),
      ).toBeDisabled();
    });
    await test.step("out-of-range page is rejected live", async () => {
      await page.getByLabel("Pages to include").fill("1-999");
      await expect(page.getByRole("alert")).toContainText("Invalid range:");
      await expect(
        page.getByRole("button", { name: "Merge PDFs" }),
      ).toBeDisabled();
    });
    await test.step("fixing the range re-enables the merge", async () => {
      await page.getByLabel("Pages to include").fill("1-2");
      await expect(
        page.getByRole("button", { name: "Merge PDFs" }),
      ).toBeEnabled();
    });
  });

  test("FR-A2: sort A–Z and move-up reorder the merge output", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await uploadFiles(page, "two-page.pdf", "one-page.pdf");
    await expectFileListed(page, "two-page.pdf", 2);
    await expectFileListed(page, "one-page.pdf", 1);
    await test.step("Sort A–Z puts one-page.pdf first", async () => {
      await page.getByRole("button", { name: "Sort A–Z" }).click();
      await expect(page.locator("ul li").first()).toContainText("one-page.pdf");
    });
    await test.step("move-up puts two-page.pdf first again", async () => {
      await page.getByRole("button", { name: "Move two-page.pdf up" }).click();
      await expect(page.locator("ul li").first()).toContainText("two-page.pdf");
    });
    const download = await runJobAndDownload(
      page,
      "Merge PDFs",
      "Your merged PDF is ready",
      /Download — /,
    );
    const bytes = await downloadBytes(download);
    expect(await pdfPageTexts(bytes)).toEqual([
      "Page A-1",
      "Page A-2",
      "Page B-1",
    ]);
  });

  test("AC-8: rotate one page and delete another in the grid, merge reflects both", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await uploadFiles(page, "five-page.pdf");
    await expectFileListed(page, "five-page.pdf", 5);
    await test.step("rotate page 2 by 90°", async () => {
      await page.getByRole("button", { name: "Page 2", exact: true }).hover();
      await page.getByRole("button", { name: "Rotate page 2" }).click();
    });
    await test.step("delete page 3", async () => {
      await page.getByRole("button", { name: "Page 3", exact: true }).hover();
      await page.getByRole("button", { name: "Delete page 3" }).click();
      await expect(page.getByText("Deleted")).toBeVisible();
    });
    const download = await runJobAndDownload(
      page,
      "Merge PDFs",
      "Your merged PDF is ready",
      /Download — /,
    );
    const bytes = await downloadBytes(download);
    expect(await pdfPageCount(bytes)).toBe(4);
    expect(await pdfPageTexts(bytes)).toEqual([
      "Page C-1",
      "Page C-2",
      "Page C-4",
      "Page C-5",
    ]);
    // Page 2 of the output is the rotated original page 2.
    expect(await pdfPageRotations(bytes)).toEqual([0, 90, 0, 0]);
  });

  test("AC-13: a 100-page PDF renders lazily — far fewer than 100 canvases", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await gotoTool(page, "merge");
    const bytes = await makePdfBytes(
      Array.from({ length: 100 }, (_, i) => `Page ${i + 1}`),
    );
    await uploadBuffer(
      page,
      "hundred-page.pdf",
      Buffer.from(bytes),
      "application/pdf",
    );
    await expectFileListed(page, "hundred-page.pdf", 100);
    await test.step("all 100 page buttons exist, but only visible pages get canvases", async () => {
      await expect(
        page.getByRole("button", { name: /^Page \d+$/ }),
      ).toHaveCount(100);
      await expect
        .poll(async () => {
          const widths = await page
            .locator("canvas")
            .evaluateAll((els) =>
              els.map((el) => (el as unknown as { width: number }).width),
            );
          // Default canvas width is 300; a rendered thumbnail is resized
          // to the 0.25-scale page width (153 for a 612pt page).
          return widths.filter((width) => width > 0 && width !== 300).length;
        })
        .toBeGreaterThan(0);
      // A thumbnail canvas is 300×150 (the element default) until the lazy
      // render draws into it and resizes it to the 0.25-scale page
      // (153×198 for a 612×792 page), so "rendered" means width !== 300.
      const renderedCanvasCount = await page.locator("canvas").evaluateAll(
        (canvases) =>
          canvases.filter((c) => {
            const sized = c as unknown as { width: number; height: number };
            return sized.width > 0 && sized.width !== 300;
          }).length,
      );
      expect(renderedCanvasCount).toBeGreaterThan(0);
      expect(renderedCanvasCount).toBeLessThan(100);
    });
  });

  test("merge keeps a rotated source page's rotation (rotated.pdf fixture)", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await page
      .locator('input[type="file"]')
      .setInputFiles([binaryFixturePath("rotated.pdf")]);
    await expectFileListed(page, "rotated.pdf", 2);
    const download = await runJobAndDownload(
      page,
      "Merge PDFs",
      "Your merged PDF is ready",
      /Download — /,
    );
    const bytes = await downloadBytes(download);
    expect(await pdfPageCount(bytes)).toBe(2);
    // Page 1 of the fixture is rotated 90°, page 2 is normal.
    expect(await pdfPageRotations(bytes)).toEqual([90, 0]);
  });
});
