/**
 * Relative base (doc 08 §8/§14, Tauri v0.2.0): the app is served from a
 * custom scheme in the desktop shell and may later live under a subpath,
 * so vite `base: './'` must emit relative asset URLs. A regression to
 * absolute `/assets/…` / `/cmaps/…` references would blank-page the
 * packaged app.
 *
 * Note on what this test can and cannot see: vite preview serves the
 * build at the server root, so a relative `./assets/…` URL *resolves* to
 * a `/assets/…` request path at runtime — network request paths cannot
 * distinguish relative from absolute here. The assertion that can tell
 * them apart is the served document itself (and the live DOM's
 * src/href attributes), so that is what is checked.
 */
import { expect, test } from "@playwright/test";

test.describe("relative base", () => {
  test("served HTML and in-page asset URLs are relative, and the app loads with no failed requests", async ({
    page,
    request,
  }) => {
    const failed: string[] = [];
    page.on("requestfailed", (req) => {
      failed.push(`${req.url()} (${req.failure()?.errorText ?? "?"})`);
    });
    page.on("response", (res) => {
      if (res.status() >= 400) {
        failed.push(`${res.url()} (HTTP ${res.status()})`);
      }
    });

    const html = await (await request.get("/")).text();
    expect(html).not.toContain('"/assets/');
    expect(html).not.toContain('"/cmaps/');
    expect(html).not.toContain('"/favicon');
    expect(html).not.toContain('src="/');
    expect(html).not.toContain('href="/');
    expect(html).toContain("./assets/");

    await page.goto("/");
    await expect(
      page.getByRole("button", { name: "Merge", exact: true }),
    ).toBeVisible();

    const urls = await page
      .locator("script[src], link[href]")
      .evaluateAll((els) =>
        els.map(
          (el) => el.getAttribute("src") ?? el.getAttribute("href") ?? "",
        ),
      );
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(
        url,
        `asset URL must be relative (base './'), got: ${url}`,
      ).toMatch(/^\.\//);
    }

    expect(failed, `failed requests during load: ${failed.join("; ")}`).toEqual(
      [],
    );
  });
});
