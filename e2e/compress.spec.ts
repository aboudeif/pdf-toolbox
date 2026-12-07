/**
 * Compress flows — AC-6, AC-7, FR-C2/C3/C5.
 * The text-only tests branch on the honest outcome the UI reports:
 * either a real saving, or the "could not be made smaller" state.
 */
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  binaryFixturePath,
  downloadBytes,
  expectFileListed,
  fixturePath,
  gotoTool,
  pdfPageCount,
  pdfPageSizes,
  pdfPageTexts,
  uploadFiles,
} from "./helpers.js";

async function uploadAndOpenCompress(
  page: Parameters<typeof gotoTool>[0],
  file: string,
  pages: number,
): Promise<void> {
  await gotoTool(page, "compress");
  await uploadFiles(page, file);
  await expectFileListed(page, file, pages);
}

test.describe("compress", () => {
  test("AC-6: Recommended shrinks an image-heavy PDF, same pages and sizes (FR-C1/C3/C5)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await gotoTool(page, "compress");
    await page
      .locator('input[type="file"]')
      .setInputFiles([binaryFixturePath("image-only.pdf")]);
    await expectFileListed(page, "image-only.pdf", 1);

    await test.step("run Recommended (default preset)", async () => {
      await expect(
        page.getByRole("radio", { name: /Recommended/ }),
      ).toBeChecked();
      await page.getByRole("button", { name: "Compress PDF" }).click();
      await expect(page.getByText("Result")).toBeVisible();
    });
    await test.step("before/after sizes and % saved are shown", async () => {
      await expect(page.getByText("Before:")).toBeVisible();
      await expect(page.getByText("After:")).toBeVisible();
      await expect(page.getByText(/saved \d+%/)).toBeVisible();
    });
    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download compressed PDF", exact: true })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("image-only-compressed.pdf");
    const bytes = await downloadBytes(download);
    const original = await readFile(binaryFixturePath("image-only.pdf"));
    expect(bytes.length).toBeLessThan(original.length);
    expect(await pdfPageCount(bytes)).toBe(1);
    expect(await pdfPageSizes(bytes)).toEqual(
      await pdfPageSizes(new Uint8Array(original)),
    );
  });

  test("0.1.1: Recommended subsets an embedded font in the real browser (wasm path), shows the breakdown, keeps the text", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await gotoTool(page, "compress");
    await page
      .locator('input[type="file"]')
      .setInputFiles([fixturePath("font-embedded.pdf")]);
    await expectFileListed(page, "font-embedded.pdf", 1);
    const original = await readFile(fixturePath("font-embedded.pdf"));

    await page.getByRole("button", { name: "Compress PDF" }).click();
    await expect(page.getByText("Result")).toBeVisible();
    // The honest breakdown: the input is (almost) all one font.
    await expect(page.getByText("What's inside this file")).toBeVisible();
    await expect(page.getByText(/DejaVuSans: .* → .*/)).toBeVisible();
    await expect(page.getByText(/saved \d+%/)).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download compressed PDF", exact: true })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("font-embedded-compressed.pdf");
    const bytes = await downloadBytes(download);
    // The 11.5 KB font program subsets to the four shown glyphs.
    expect(bytes.length).toBeLessThan(original.length * 0.6);
    expect(await pdfPageCount(bytes)).toBe(1);
    expect(await pdfPageTexts(bytes)).toEqual(["Hello"]);
  });

  test("AC-7: Quick (Low) on a text-only PDF saves a little and never hands back a larger file", async ({
    page,
  }) => {
    await uploadAndOpenCompress(page, "five-page.pdf", 5);
    const original = await readFile(fixturePath("five-page.pdf"));
    await page.getByRole("radio", { name: /Low/ }).click();
    await page.getByRole("button", { name: "Compress PDF" }).click();
    await expect(page.getByText("Result")).toBeVisible();
    await expect(page.getByText("Before:")).toBeVisible();
    await expect(page.getByText("After:")).toBeVisible();

    if (
      await page.getByText("This file could not be made smaller.").isVisible()
    ) {
      await test.step("original is offered only as an explicit choice", async () => {
        await expect(
          page.getByRole("button", { name: "Download the original instead" }),
        ).toBeVisible();
        const downloadPromise = page.waitForEvent("download");
        await page
          .getByRole("button", {
            name: "Download the original instead",
            exact: true,
          })
          .click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe("five-page.pdf");
        const bytes = await downloadBytes(download);
        expect(bytes.length).toBe(original.length);
      });
    } else {
      await test.step("a real saving is shown and the file is not larger", async () => {
        await expect(page.getByText(/saved \d+%/)).toBeVisible();
        const downloadPromise = page.waitForEvent("download");
        await page
          .getByRole("button", { name: "Download compressed PDF", exact: true })
          .click();
        const download = await downloadPromise;
        const bytes = await downloadBytes(download);
        expect(bytes.length).toBeLessThanOrEqual(original.length);
        expect(await pdfPageCount(bytes)).toBe(5);
      });
    }
  });

  test("AC-7: Recommended on a text-only PDF never hands back a larger file", async ({
    page,
  }) => {
    await uploadAndOpenCompress(page, "five-page.pdf", 5);
    const original = await readFile(fixturePath("five-page.pdf"));
    await page.getByRole("button", { name: "Compress PDF" }).click();
    await expect(page.getByText("Result")).toBeVisible();
    if (
      await page.getByText("This file could not be made smaller.").isVisible()
    ) {
      await expect(
        page.getByRole("button", { name: "Download the original instead" }),
      ).toBeVisible();
    } else {
      await expect(page.getByText(/saved \d+%/)).toBeVisible();
      const downloadPromise = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Download compressed PDF", exact: true })
        .click();
      const download = await downloadPromise;
      const bytes = await downloadBytes(download);
      expect(bytes.length).toBeLessThanOrEqual(original.length);
      expect(await pdfPageCount(bytes)).toBe(5);
      expect(await pdfPageTexts(bytes)).toEqual([
        "Page C-1",
        "Page C-2",
        "Page C-3",
        "Page C-4",
        "Page C-5",
      ]);
    }
  });

  test("AC-7: compressing an already-compressed file honestly reports it could not shrink", async ({
    page,
  }) => {
    // First pass: a real 5% saving on the text-only fixture.
    await uploadAndOpenCompress(page, "five-page.pdf", 5);
    await page.getByRole("button", { name: "Compress PDF" }).click();
    await expect(page.getByText("Result")).toBeVisible();
    await expect(page.getByText(/saved \d+%/)).toBeVisible();
    const firstPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download compressed PDF", exact: true })
      .click();
    const compressedBytes = await downloadBytes(await firstPromise);

    // Second pass on the already-compressed output: nothing left to save.
    await gotoTool(page, "compress");
    await page.locator('input[type="file"]').setInputFiles([
      {
        name: "five-page-compressed.pdf",
        buffer: compressedBytes,
        mimeType: "application/pdf",
      },
    ]);
    await expectFileListed(page, "five-page-compressed.pdf", 5);
    await page.getByRole("radio", { name: /Low/ }).click();
    await page.getByRole("button", { name: "Compress PDF" }).click();
    await expect(page.getByText("Result")).toBeVisible();
    await expect(
      page.getByText("This file could not be made smaller."),
    ).toBeVisible();
    await expect(page.getByText(/saved \d+%/)).toBeHidden();
    await test.step("the original is offered only as an explicit choice", async () => {
      const originalPromise = page.waitForEvent("download");
      await page
        .getByRole("button", {
          name: "Download the original instead",
          exact: true,
        })
        .click();
      const download = await originalPromise;
      expect(download.suggestedFilename()).toBe("five-page-compressed.pdf");
      const bytes = await downloadBytes(download);
      expect(bytes.length).toBe(compressedBytes.length);
    });
  });

  test("FR-C5: Recommended on a real-world export keeps page count and text", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await gotoTool(page, "compress");
    await page
      .locator('input[type="file"]')
      .setInputFiles([binaryFixturePath("real-world-export.pdf")]);
    await expectFileListed(page, "real-world-export.pdf", 4);
    const original = await readFile(binaryFixturePath("real-world-export.pdf"));
    const originalTexts = await pdfPageTexts(new Uint8Array(original));
    await page.getByRole("button", { name: "Compress PDF" }).click();
    await expect(page.getByText("Result")).toBeVisible();
    if (
      await page.getByText("This file could not be made smaller.").isVisible()
    ) {
      // Honest outcome: nothing to download as a compressed file.
      await expect(
        page.getByRole("button", { name: "Download the original instead" }),
      ).toBeVisible();
    } else {
      const downloadPromise = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Download compressed PDF", exact: true })
        .click();
      const download = await downloadPromise;
      const bytes = await downloadBytes(download);
      expect(bytes.length).toBeLessThanOrEqual(original.length);
      expect(await pdfPageCount(bytes)).toBe(4);
      expect(await pdfPageTexts(bytes)).toEqual(originalTexts);
    }
  });
});
