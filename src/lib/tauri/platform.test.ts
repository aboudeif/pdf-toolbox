import { afterEach, describe, expect, it } from "vitest";

import { isTauri } from "./platform";

describe("isTauri", () => {
  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI__;
  });

  it("is false in the plain web build (no __TAURI__ global)", () => {
    expect(isTauri()).toBe(false);
  });

  it("is true when the Tauri webview exposes window.__TAURI__", () => {
    (window as unknown as Record<string, unknown>).__TAURI__ = {};
    expect(isTauri()).toBe(true);
  });
});
