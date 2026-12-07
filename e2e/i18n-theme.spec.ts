/**
 * i18n + theme — AC-16, FR-F2/F3: Arabic switches the document to RTL
 * with Arabic strings, and the theme toggle switches to dark mode.
 */
import { expect, test } from "@playwright/test";

test.describe("i18n and theme", () => {
  test("AC-16: switching to Arabic renders RTL with Arabic strings", async ({
    page,
  }) => {
    await page.goto("/");
    await test.step("default is English, LTR", async () => {
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(
        page.getByRole("button", { name: "Merge", exact: true }),
      ).toBeVisible();
    });
    await test.step("switch to Arabic", async () => {
      await page.locator("#language-select").selectOption("ar");
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expect(page.locator("html")).toHaveAttribute("lang", "ar");
      await expect(
        page.getByRole("button", { name: "دمج", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "تقسيم", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "ادمج عدة ملفات PDF في ملف واحد، بالترتيب الذي تختاره. وحدّد الصفحات التي تريدها من كل ملف.",
        ),
      ).toBeVisible();
      await expect(
        page
          .locator("footer")
          .getByText(
            "تُعالَج الملفات في متصفحك. ولا تُرفَع أبدًا. إغلاق التبويب يحذفها من الذاكرة.",
          ),
      ).toBeVisible();
    });
    await test.step("switch back to English", async () => {
      await page.locator("#language-select").selectOption("en");
      await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
      await expect(
        page.getByRole("button", { name: "Merge", exact: true }),
      ).toBeVisible();
    });
  });

  test("FR-F2: theme toggle switches to dark mode", async ({ page }) => {
    await page.goto("/");
    const root = page.locator("html");
    await test.step("starts light (OS default in headless Chromium)", async () => {
      await expect(root).not.toHaveClass(/dark/);
    });
    await test.step("two toggles: system → light → dark", async () => {
      const toggle = page.getByRole("button", {
        name: /Switch to (dark|light) theme|Follow system theme/,
      });
      await toggle.click();
      await toggle.click();
      await expect(root).toHaveClass(/dark/);
      const background = await page.evaluate(
        "getComputedStyle(document.querySelector('.min-h-screen')).backgroundColor",
      );
      // Tailwind v4 zinc-950, reported as oklch by the browser.
      expect(background).toBe("oklch(0.141 0.005 285.823)");
    });
    await test.step("one more toggle returns to system (light here)", async () => {
      await page.getByRole("button", { name: "Follow system theme" }).click();
      await expect(root).not.toHaveClass(/dark/);
    });
  });
});
