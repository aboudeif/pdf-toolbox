/**
 * HarfBuzz font subsetter — browser-safe port of `subset-font@2.10.0`'s
 * core logic (BSD-3-Clause, github.com/papandreou/subset-font), which
 * drives the `harfbuzzjs` wasm build of `hb-subset` (MIT).
 *
 * Differences vs `subset-font` itself (which is Node-only — it uses `fs`
 * and `require.resolve` to load the wasm):
 *
 * - No `fs` / `require.resolve`: the caller supplies the wasm bytes.
 * - No fontverter: PDF-embedded fonts (FontFile2/FontFile3) are already
 *   raw sfnt (TTF or CFF-OTF); WOFF/WOFF2 never occur inside a PDF.
 * - ESM, no p-limit (callers serialize if needed).
 * - The keep-set is Unicode code points, not text: the font-usage
 *   walker already produces code points, and building a JS string from
 *   them just to re-parse it would be wasteful.
 *
 * The port was verified byte-identical to `subset-font` on the Segoe UI
 * Emoji program (10,504 bytes for the same keep-set).
 *
 * Known limitation: this wasm build drops COLR/CPAL colour tables, so
 * colour glyphs (emoji) in a subset font render monochrome. The glyphs
 * themselves stay valid; only the colour is lost. See `fontSubset.ts`,
 * which reports it per font.
 *
 * CID fonts (0.2.2): a CIDFontType2 with `CIDToGIDMap /Identity` addresses
 * its glyphs by their original IDs — the 2-byte codes in the content
 * stream ARE glyph IDs. `hb-subset` renumbers glyphs by default, so a
 * plain Unicode-only subset silently breaks such a font: the old codes
 * point at the wrong glyphs (or at .notdef, rendering as blanks). When
 * the caller passes the shown glyph IDs (`glyphIds`), subsetting keeps
 * them with `HB_SUBSET_FLAGS_RETAIN_GIDS` and adds them to the subset
 * input's glyph set, so every shown code — including ligatures such as
 * "fi"/"fl", which no single Unicode code point reaches — stays at its
 * original ID and renders exactly as before.
 */

const HB_SUBSET_SETS_LAYOUT_FEATURE_TAG = 6;

/**
 * HarfBuzz subset flag (hb-subset.h): keep each retained glyph at its
 * original glyph ID instead of renumbering. Required for CID fonts (see
 * the module doc): without it, Identity-mapped CIDs point at the wrong
 * glyphs after subsetting.
 */
const HB_SUBSET_FLAGS_RETAIN_GIDS = 2;

interface HarfBuzzExports extends Record<string, unknown> {
  memory: WebAssembly.Memory;
  _initialize: () => void;
  malloc: (size: number) => number;
  free: (ptr: number) => void;
  hb_subset_input_create_or_fail: () => number;
  hb_subset_input_destroy: (input: number) => void;
  hb_subset_input_set: (input: number, set: number) => number;
  hb_subset_input_set_flags: (input: number, flags: number) => void;
  hb_subset_input_unicode_set: (input: number) => number;
  hb_subset_input_glyph_set: (input: number) => number;
  hb_blob_create: (
    data: number,
    length: number,
    mode: number,
    userData: number,
    destroy: number,
  ) => number;
  hb_blob_destroy: (blob: number) => void;
  hb_blob_get_data: (blob: number, length: number) => number;
  hb_blob_get_length: (blob: number) => number;
  hb_face_create: (blob: number, index: number) => number;
  hb_face_destroy: (face: number) => void;
  hb_face_reference_blob: (face: number) => number;
  hb_subset_or_fail: (face: number, input: number) => number;
  hb_set_clear: (set: number) => void;
  hb_set_invert: (set: number) => void;
  hb_set_add: (set: number, codePoint: number) => void;
}

let wasmPromise: Promise<HarfBuzzExports> | null = null;

/** Instantiate the harfbuzz-subset wasm once. `wasmBytes` is its bytes. */
export function initHarfbuzz(wasmBytes: ArrayBuffer): Promise<HarfBuzzExports> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const {
        instance: { exports },
      } = await WebAssembly.instantiate(wasmBytes);
      const hb = exports as unknown as HarfBuzzExports;
      hb._initialize();
      return hb;
    })();
  }
  return wasmPromise;
}

/**
 * Subset a TTF (glyf) or OTF (CFF) font to the given Unicode code
 * points. Returns the subset font bytes (same flavour: TTF stays TTF,
 * OTF stays OTF). Throws when the wasm fails or the subset is empty —
 * the caller keeps the original font in that case.
 *
 * `glyphIds` — the glyph IDs actually shown (only meaningful for CID
 * fonts, where the shown codes ARE glyph IDs): when non-empty, the
 * subset keeps those glyphs at their original IDs
 * (`HB_SUBSET_FLAGS_RETAIN_GIDS`) so Identity-mapped CIDs keep
 * rendering the right glyphs, including ligatures. Without it, glyphs
 * are renumbered (smaller output) and the font is only safe behind a
 * Unicode code-point mapping, i.e. for simple (non-CID) fonts.
 */
export async function subsetFontBytes(
  fontBytes: Uint8Array,
  codePoints: Iterable<number>,
  wasmBytes: ArrayBuffer,
  glyphIds?: Iterable<number>,
): Promise<Uint8Array> {
  const hb = await initHarfbuzz(wasmBytes);
  const getHeapu8 = (): Uint8Array => new Uint8Array(hb.memory.buffer);

  const input = hb.hb_subset_input_create_or_fail();
  if (input === 0) {
    throw new Error("hb_subset_input_create_or_fail returned 0");
  }

  const fontBuf = new Uint8Array(fontBytes);
  const fontPtr = hb.malloc(fontBuf.byteLength);
  getHeapu8().set(fontBuf, fontPtr);

  // HB_MEMORY_MODE_WRITABLE = 2
  const blob = hb.hb_blob_create(fontPtr, fontBuf.byteLength, 2, 0, 0);
  const face = hb.hb_face_create(blob, 0);
  hb.hb_blob_destroy(blob);

  // Keep all layout features (equivalent of --layout-features=*)
  const layoutFeatures = hb.hb_subset_input_set(
    input,
    HB_SUBSET_SETS_LAYOUT_FEATURE_TAG,
  );
  hb.hb_set_clear(layoutFeatures);
  hb.hb_set_invert(layoutFeatures);

  // Unicode set from the keep-set code points
  const inputUnicodes = hb.hb_subset_input_unicode_set(input);
  for (const cp of codePoints) {
    hb.hb_set_add(inputUnicodes, cp);
  }

  // Glyph set from the shown glyph IDs (CID fonts only): keep them at
  // their original IDs so Identity-mapped CIDs stay valid. A glyph set
  // without RETAIN_GIDS would still renumber, so the flag goes with it.
  const glyphIdList = glyphIds ? [...glyphIds] : [];
  if (glyphIdList.length > 0) {
    hb.hb_subset_input_set_flags(input, HB_SUBSET_FLAGS_RETAIN_GIDS);
    const inputGlyphs = hb.hb_subset_input_glyph_set(input);
    for (const gid of glyphIdList) {
      hb.hb_set_add(inputGlyphs, gid);
    }
  }

  let subset: number;
  try {
    subset = hb.hb_subset_or_fail(face, input);
    if (subset === 0) throw new Error("hb_subset_or_fail returned 0");
  } finally {
    hb.hb_subset_input_destroy(input);
  }

  const result = hb.hb_face_reference_blob(subset);
  const offset = hb.hb_blob_get_data(result, 0);
  const len = hb.hb_blob_get_length(result);
  if (len === 0) throw new Error("subset produced 0 bytes");
  const out = new Uint8Array(getHeapu8().subarray(offset, offset + len));

  hb.hb_blob_destroy(result);
  hb.hb_face_destroy(subset);
  hb.hb_face_destroy(face);
  hb.free(fontPtr);

  return out;
}

/**
 * Does this sfnt font carry colour tables? Read the table directory
 * (12-byte header + 16-byte records) for `COLR` / `CPAL`. The wasm
 * subsetter drops both, so a font that has them loses colour when
 * subset — the subsetter reports that honestly per font.
 */
export function hasColorTables(fontBytes: Uint8Array): boolean {
  if (fontBytes.length < 12) return false;
  const numTables = (fontBytes[4] << 8) | fontBytes[5];
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16;
    if (off + 4 > fontBytes.length) return false;
    const tag = String.fromCharCode(
      fontBytes[off],
      fontBytes[off + 1],
      fontBytes[off + 2],
      fontBytes[off + 3],
    );
    if (tag === "COLR" || tag === "CPAL") return true;
  }
  return false;
}
