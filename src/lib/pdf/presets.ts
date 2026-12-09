/**
 * Compress presets (doc 02 FR-C2; final values doc 07 §3.7): the single
 * authoritative source for preset → mode / JPEG quality / downsample DPI.
 *
 * The UI store and the engine both read this module, so the values cannot
 * drift apart (they did: the store's `low` carried 0.85/150 while the
 * engine's carried 0/0). The documented values are the store's — Low
 * passes 0.85/150, ignored by Quick, exactly as recorded in doc 07 §3.7.
 *
 * Pure data only — no pdf-lib or browser imports — so the store can
 * import this without pulling the PDF engine into the first paint.
 */

import type { CompressPreset } from "./types";

export interface CompressPresetSettings {
  mode: "quick" | "smart";
  jpegQuality: number;
  downsampleDpi: number;
}

/**
 * Final preset values (doc 02 §8 item 3 — tuned at implementation,
 * recorded here and in doc 07 §3.7):
 * - Low → Quick (lossless re-save + font trimming, no image work).
 * - Recommended → Smart, JPEG quality 0.85, downsample to 150 DPI.
 * - Extreme → Smart, JPEG quality 0.70, downsample to 72 DPI.
 */
export const COMPRESS_PRESETS: Record<CompressPreset, CompressPresetSettings> =
  {
    low: { mode: "quick", jpegQuality: 0.85, downsampleDpi: 150 },
    recommended: { mode: "smart", jpegQuality: 0.85, downsampleDpi: 150 },
    extreme: { mode: "smart", jpegQuality: 0.7, downsampleDpi: 72 },
  };

/** Preset order for the UI preset cards (low → recommended → extreme). */
export const COMPRESS_PRESET_ORDER: CompressPreset[] = [
  "low",
  "recommended",
  "extreme",
];
