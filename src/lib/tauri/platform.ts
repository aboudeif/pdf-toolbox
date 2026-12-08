/**
 * Tauri shell detection — the single platform branch point for the
 * desktop shell (doc 08 §9: platform branches live only at the shell
 * boundary — downloads, file intake, caps — never inside lib/pdf/, the
 * worker, or the preview engine).
 *
 * The desktop build sets `app.withGlobalTauri: true` in
 * tauri.conf.json, so the Tauri webview exposes `window.__TAURI__`.
 * The web build never has it. Always guard with `typeof window` —
 * this module is also imported by Vitest tests running in jsdom, where
 * `window` may be stubbed or absent.
 */

declare global {
  interface Window {
    __TAURI__?: unknown;
  }
}

export function isTauri(): boolean {
  return (
    typeof window !== "undefined" && typeof window.__TAURI__ !== "undefined"
  );
}
