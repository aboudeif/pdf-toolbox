/**
 * Intake errors — AC-9, AC-10, AC-11, FR-E1/E2/E3.
 * The oversize test fakes a >50 MB file in memory (header only): the size
 * gate runs before parsing, so no real 50 MB fixture is needed.
 */
import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  binaryFixturePath,
  expectFileListed,
  fixturePath,
  gotoTool,
  makeLargePdfBytes,
  uploadBuffer,
} from "./helpers.js";

const MAX_FILE_BYTES = 50 * 1024 * 1024;

test.describe("errors", () => {
  test("AC-11: a non-PDF file is rejected by the magic-byte check", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await uploadBuffer(
      page,
      "notes.txt",
      Buffer.from("hello world, this is not a PDF"),
      "text/plain",
    );
    await expect(page.getByRole("alert")).toContainText(
      "notes.txt — This file is not a PDF. Check the file and try again.",
    );
    await expect(page.getByText("No files yet.")).toBeVisible();
  });

  test("AC-11: a renamed .exe is rejected but a good file in the same job still processes", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await page.locator('input[type="file"]').setInputFiles([
      {
        name: "fake.pdf",
        buffer: Buffer.from("MZ\x90\x00garbage"),
        mimeType: "application/pdf",
      },
      {
        name: "two-page.pdf",
        buffer: await readFile(fixturePath("two-page.pdf")),
        mimeType: "application/pdf",
      },
    ]);
    await expect(page.getByRole("alert")).toContainText(
      "fake.pdf — This file is not a PDF. Check the file and try again.",
    );
    await expectFileListed(page, "two-page.pdf", 2);
  });

  test("FR-E9: a malformed PDF (valid header, garbage body) is rejected", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await page
      .locator('input[type="file"]')
      .setInputFiles([binaryFixturePath("malformed.pdf")]);
    await expect(page.getByRole("alert")).toContainText(
      "malformed.pdf — This PDF looks damaged and could not be opened.",
    );
    await expect(page.getByText("No files yet.")).toBeVisible();
  });

  test("AC-10: encrypted PDF prompts for a password; wrong fails, test123 opens it", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await page
      .locator('input[type="file"]')
      .setInputFiles([binaryFixturePath("encrypted.pdf")]);
    await test.step("password dialog appears", async () => {
      await expect(
        page.getByRole("dialog", { name: "Password required" }),
      ).toBeVisible();
      await expect(
        page.getByText("“encrypted.pdf” is password protected."),
      ).toBeVisible();
    });
    await test.step("wrong password shows a clear error", async () => {
      await page.getByLabel("PDF password").fill("wrongpass");
      await page.getByRole("button", { name: "Open file" }).click();
      await expect(
        page.getByText("Wrong password. Please try again."),
      ).toBeVisible();
    });
    await test.step("correct password opens the file", async () => {
      await page.getByLabel("PDF password").fill("test123");
      await page.getByRole("button", { name: "Open file" }).click();
      await expect(
        page.getByRole("dialog", { name: "Password required" }),
      ).toBeHidden();
      await expectFileListed(page, "encrypted.pdf", 1);
    });
  });

  test("AC-9: a file over the 50 MB cap is rejected before parsing", async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    await gotoTool(page, "merge");
    // Playwright refuses in-memory buffers over 50 MB, so the fake file
    // is written to the test's (ephemeral) output dir first. It is only
    // a %PDF- header plus zero padding — the size gate runs before any
    // parsing, so no real 50 MB fixture is needed.
    const oversize = Buffer.alloc(MAX_FILE_BYTES + 1);
    oversize.write("%PDF-1.4");
    const path = testInfo.outputPath("huge.pdf");
    await writeFile(path, oversize);
    await page.locator('input[type="file"]').setInputFiles([path]);
    await expect(page.getByRole("alert")).toContainText(
      "huge.pdf — This file is over the 50 MB limit. For larger files, use a desktop tool such as PDFsam or Stirling PDF.",
    );
    await expect(page.getByText("No files yet.")).toBeVisible();
  });

  test("AC-9: a real 30 MB PDF shows the large-file warning", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await gotoTool(page, "merge");
    const large = await makeLargePdfBytes(30 * 1024 * 1024);
    expect(large.length).toBeGreaterThanOrEqual(25 * 1024 * 1024);
    await uploadBuffer(page, "large30.pdf", large, "application/pdf");
    await expectFileListed(page, "large30.pdf", 1);
    await expect(
      page.getByText(
        "Large file — may be slow. Close other tabs for the best result.",
      ),
    ).toBeVisible();
  });
});
