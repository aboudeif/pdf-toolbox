/**
 * Privacy — AC-12 / FR-E7/E8: no network request leaves localhost during a
 * full merge run, the privacy copy is present, and the tools keep working
 * after the tab goes offline.
 */
import { expect, test } from "@playwright/test";
import {
  runJobAndDownload,
  expectFileListed,
  gotoTool,
  uploadFiles,
} from "./helpers.js";

const PRIVACY_LINE =
  "Files are processed in your browser. They are never uploaded. Closing the tab deletes them from memory.";

test.describe("privacy", () => {
  test("AC-12: no request leaves localhost during a full merge run", async ({
    page,
  }) => {
    const externalRequests: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (url.startsWith("http://") || url.startsWith("https://")) {
        const host = new URL(url).hostname;
        if (host !== "127.0.0.1" && host !== "localhost") {
          externalRequests.push(url);
        }
      }
    });
    await gotoTool(page, "merge");
    await uploadFiles(page, "three-page.pdf", "two-page.pdf");
    await expectFileListed(page, "three-page.pdf", 3);
    await expectFileListed(page, "two-page.pdf", 2);
    await runJobAndDownload(
      page,
      "Merge PDFs",
      "Your merged PDF is ready",
      /Download — /,
    );
    expect(externalRequests).toEqual([]);
  });

  test("FR-E8: the privacy copy is in the footer and the privacy dialog", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("footer").getByText(PRIVACY_LINE)).toBeVisible();
    await page.getByRole("button", { name: "Privacy" }).first().click();
    await expect(page.getByRole("dialog", { name: "Privacy" })).toBeVisible();
    await expect(page.getByText("What leaves your device")).toBeVisible();
    await expect(
      page.getByText(
        "Nothing. There is no upload, no account, and no analytics by default.",
      ),
    ).toBeVisible();
  });

  test("AC-12: tools keep working after the tab goes offline", async ({
    page,
  }) => {
    await gotoTool(page, "merge");
    await uploadFiles(page, "two-page.pdf");
    await expectFileListed(page, "two-page.pdf", 2);
    // The worker is already loaded by the first parse; going offline now
    // must not break the job (FR-E8: load once, go offline, tools work).
    await page.context().setOffline(true);
    try {
      const download = await runJobAndDownload(
        page,
        "Merge PDFs",
        "Your merged PDF is ready",
        /Download — /,
      );
      expect(download.suggestedFilename()).toBe("two-page-merged.pdf");
    } finally {
      await page.context().setOffline(false);
    }
  });
});
