/**
 * Accessibility — AC-15: axe scan clean on each tool screen with a file
 * loaded, and a keyboard-only walk that reaches the main controls and can
 * operate the tool tabs.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  expectFileListed,
  gotoTool,
  uploadFiles,
  type ToolId,
} from "./helpers.js";

async function expectNoAxeViolations(page: Page, tool: ToolId): Promise<void> {
  await gotoTool(page, tool);
  await uploadFiles(page, "five-page.pdf");
  await expectFileListed(page, "five-page.pdf", 5);
  // Let the thumbnail canvases render so the scan sees the real screen.
  // (Canvas width is 300 until the lazy render draws into it and resizes
  // it to the 0.25-scale page width, 153 for a 612pt page.)
  await expect
    .poll(async () => {
      const widths = await page
        .locator("canvas")
        .evaluateAll((els) =>
          els.map((el) => (el as unknown as { width: number }).width),
        );
      return widths.filter((width) => width > 0 && width !== 300).length;
    })
    .toBeGreaterThan(0);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}

test.describe("a11y", () => {
  test("axe scan is clean on the merge screen with a file loaded", async ({
    page,
  }) => {
    await expectNoAxeViolations(page, "merge");
  });

  test("axe scan is clean on the split screen with a file loaded", async ({
    page,
  }) => {
    await expectNoAxeViolations(page, "split");
  });

  test("axe scan is clean on the compress screen with a file loaded", async ({
    page,
  }) => {
    await expectNoAxeViolations(page, "compress");
  });

  test("keyboard-only: Tab reaches the main controls and tabs switch tools", async ({
    page,
  }) => {
    // Load the app directly (merge is the default tool) so the Tab walk
    // starts from the top of the page instead of from a clicked nav button.
    await page.goto("/");
    await uploadFiles(page, "two-page.pdf");
    await expectFileListed(page, "two-page.pdf", 2);

    // Walk the tab order from the top of the page and collect the
    // accessible names of everything that receives focus.
    const focusedNames = new Set<string>();
    await page.keyboard.press("Tab");
    for (let i = 0; i < 80; i++) {
      const focus = page.locator(":focus");
      const name =
        (await focus.getAttribute("aria-label")) ??
        (await focus.textContent())?.trim().slice(0, 60) ??
        "";
      if (name) focusedNames.add(name);
      if (name === "Merge PDFs") break;
      await page.keyboard.press("Tab");
    }
    expect([...focusedNames]).toContain("Skip to main content");
    expect([...focusedNames]).toContain("Browse files");
    expect([...focusedNames]).toContain("Merge PDFs");

    await test.step("tool tabs are operable by keyboard", async () => {
      const splitTab = page.getByRole("button", { name: "Split", exact: true });
      await splitTab.focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByRole("button", { name: "Split PDF" }),
      ).toBeVisible();
      const mergeTab = page.getByRole("button", { name: "Merge", exact: true });
      await mergeTab.focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByRole("button", { name: "Merge PDFs" }),
      ).toBeVisible();
    });

    await test.step("a thumbnail is reachable and selectable by keyboard", async () => {
      const thumb = page.getByRole("button", { name: "Page 1", exact: true });
      await thumb.focus();
      await page.keyboard.press("Enter");
      await expect(thumb).toHaveAttribute("aria-pressed", "true");
    });
  });
});
