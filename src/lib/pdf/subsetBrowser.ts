/**
 * Browser entry point for the font subsetter, loaded lazily.
 *
 * The harfbuzz-subset wasm (~684 KB) is emitted as a separate asset and
 * fetched only on the first Smart-compress run that actually has a font
 * to subset — it is never part of the main JS bundle or the first paint.
 * The fetch is cached: later fonts in the same session reuse the bytes.
 *
 * This module is imported with a dynamic `import()` from `compress.ts`
 * only when font candidates exist, so unit tests never touch it (Vitest
 * cannot resolve the `?url` wasm import the same way Vite does — the
 * real fetch path is covered by Playwright E2E).
 */

import wasmUrl from "harfbuzzjs/dist/harfbuzz-subset.wasm?url";

import { subsetFontBytes } from "./subsetCore";
import type { FontSubsetter } from "./fontSubset";

let wasmBytesPromise: Promise<ArrayBuffer> | null = null;

function loadWasmBytes(): Promise<ArrayBuffer> {
  if (!wasmBytesPromise) {
    wasmBytesPromise = fetch(wasmUrl).then((response) => {
      if (!response.ok) {
        throw new Error(`failed to fetch subset wasm: ${response.status}`);
      }
      return response.arrayBuffer();
    });
  }
  return wasmBytesPromise;
}

/** A {@link FontSubsetter} backed by the lazily fetched harfbuzz wasm. */
export function createBrowserSubsetter(): FontSubsetter {
  return {
    async subset(
      fontBytes: Uint8Array,
      codePoints: Iterable<number>,
      glyphIds?: Iterable<number>,
    ): Promise<Uint8Array> {
      const wasmBytes = await loadWasmBytes();
      return subsetFontBytes(fontBytes, codePoints, wasmBytes, glyphIds);
    },
  };
}
