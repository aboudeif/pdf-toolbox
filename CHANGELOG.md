# Changelog

All notable changes to PDF Toolbox will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.2] - 2026-12-09

### Fixed

- **CID fonts no longer render with the wrong glyphs after compressing.**
  For Identity-CID fonts (the kind Word produces for Aptos, Segoe UI
  Emoji and SymbolMT) the 2-byte codes in the content stream _are_
  glyph IDs, but the subsetter only kept Unicode code points and let
  HarfBuzz renumber glyphs — so the old codes pointed at the wrong
  glyphs (or `.notdef`) while text extraction still looked right
  through ToUnicode. The subsetter now keeps glyphs at their original
  IDs (`HB_SUBSET_FLAGS_RETAIN_GIDS` + the glyph set, including the
  `ff`/`fi`/`fl` ligature glyphs that only the glyph set covers) and
  refuses fonts whose CID map is not the identity
  (`cid-map-not-identity`). A regression test compresses a real
  Identity-CID fixture and asserts every shown code point maps to the
  same glyph ID in the output cmap — extraction alone would pass even
  with the bug, so the cmap is the assertion.
- **Low (Quick) compression now subsets fonts too.** Quick only
  re-saved and stripped metadata, so a font-heavy, image-free file
  like a CV could not shrink at all and the app reported that it
  "could not be made smaller". Low is still lossless — re-save plus
  font trimming, no image work — and now shrinks the same CV from
  3.8 MB to 54 KB (99%), identical to Smart on image-free files.
- **Font subsets are re-compressed instead of stored raw.** The
  FlateDecode check compared against `"FlateDecode"` while
  `filterNames()` returns `"/FlateDecode"`, so the re-compress branch
  never ran: subsets were stored raw and keep-if-smaller compared a
  raw subset against a compressed original, skipping fonts that would
  shrink when re-compressed (Aptos Display: 14,754 B kept as-is
  instead of 9,713 B). Fixed in both places; a regression test covers
  a FlateDecode font stream end to end.
- **Codespace-width detection in the ToUnicode/CMap walk.** A typo
  (`begincodespacersange`) meant the codespace range never matched a
  real CMap, so the walker fell back to a max-key heuristic that
  reads 1-byte codes for a 2-byte CMap and garbles the walk.

### Notes

- Colour emoji still render monochrome after subsetting (the wasm
  build drops COLR/CPAL); glyphs stay correct and selectable.
- hb-subset drops the cmap table when the subset cmap is empty
  (SymbolMT: the kept Unicode is not in the font's (3, 0) symbol
  cmap). Harmless for CID fonts — rendering uses CID → GID and
  extraction uses ToUnicode — and unchanged since 0.1.1.

## [0.2.1] - 2026-12-08

### Changed

- **Technical Requirements compliance cleanup (Master Instructions §6.2/§6.3).**
  No behaviour change — every fix is an internal refactor, verified by the
  full test suite and CI:
  - File-size limits (50/100/25 MB) and the `%PDF-` magic-byte scan now
    have a single authoritative source in `src/shared/config.ts`; the
    dead duplicate validator in `src/lib/pdf/validate.ts` (imported by
    nothing but its own test) was deleted.
  - Compress presets now have a single source in `src/lib/pdf/presets.ts`
    — the store and the engine copies disagreed on the Low preset
    (0.85/150 vs 0/0); the documented values from doc 07 §3.7 are kept.
  - Page-range errors are now i18n keys (`range.*`, EN + AR) instead of
    hardcoded English sentences, so range errors follow the active
    locale; the engine only logs the error key.
  - Magic numbers are named constants with units: Blob-URL revoke delay
    (60 s), fallback page width (US Letter, 612 pt), barely-shrank
    threshold (5%), zlib/ZIP levels, thumbnail scale (0.25) and preload
    margin.
  - The `filterNames` helper and the output-naming conventions
    (`-merged` / `-compressed` / `-split.zip` / `-extract.zip`) are each
    defined once, in `src/lib/pdf/filters.ts` and `src/shared/naming.ts`.

## [0.2.0] - 2026-12-08

### Added

- **Desktop app (Tauri 2.13).** PDF Toolbox now ships as a real desktop
  app for Windows (NSIS installer), macOS (universal DMG, Apple Silicon
  - Intel) and Linux (.deb + AppImage), distributed via GitHub Releases.
    It is the same single codebase as the web app — same tools, same
    limits, same offline privacy — wrapped in a thin native shell (~5 MB
    download on Linux, vs ~100 MB+ for an Electron build).
- **Native save dialog on desktop.** Downloads in the desktop app open
  the system save dialog (pre-filled with the output name, PDF/ZIP
  filter) and write the file where you choose. Cancelling the dialog
  saves nothing and reports no error; a failed write now shows a clear
  error banner in the app. The web download path (Blob URL + anchor,
  iOS fallback) is unchanged.
- **Drag-and-drop file intake on desktop.** Dropping PDF files onto the
  desktop window reads them through the native file API (this is what
  makes drops work on Linux, where the webview only yields a file URI)
  and feeds them through the same validation and size caps as the file
  picker.
- **"Support the developer" footer link (wired, hidden until a link
  exists).** The footer now supports a Patreon link; it stays hidden
  until a Patreon URL is provided.
- **Release workflow.** Tagging `v*` builds the desktop installers on
  Windows, macOS and Linux and publishes them to a GitHub Release with
  `SHA256SUMS.txt`. No secrets are required: the workflow runs on
  `GITHUB_TOKEN` alone.

### Changed

- **Relative asset base.** The web build now uses `base: './'` and the
  pdf.js CMap path is relative to the build base, so the app also loads
  correctly from a subpath or a custom (Tauri/Capacitor) scheme instead
  of only from a domain root. The Content Security Policy adds
  `'wasm-unsafe-eval'` to `script-src` so the HarfBuzz font-subsetting
  wasm instantiates in desktop/mobile webviews (WebKit); it permits
  wasm compilation only, not JavaScript `eval()`.
- Version bumped to 0.2.0. Tauri dependencies pinned:
  `@tauri-apps/api` 2.13.0, `@tauri-apps/plugin-dialog` 2.9.0,
  `@tauri-apps/plugin-fs` 2.8.0, `@tauri-apps/cli` 2.13.0 (dev); Rust
  crates `tauri` 2.13.0, `tauri-plugin-dialog` 2.9.0, `tauri-plugin-fs`
  2.8.0 (Cargo.lock committed).
- Tests: Vitest 198/198 (27 files), Playwright 35/35 (8 spec files) —
  5 new tests for the desktop save bridge, drag-drop intake, platform
  detection and Patreon wiring, plus a relative-asset E2E test.

### Fixed

- ESLint parsed the generated JS under `src-tauri/target/` after a local
  `tauri build` (11 parse errors); `src-tauri/target` and
  `src-tauri/gen` are now ignored, matching `.gitignore`.

### Known limitations (0.2.0)

- The desktop app is **not code-signed or notarized**: Windows
  SmartScreen warns on first run ("Unknown publisher") and macOS
  Gatekeeper blocks the first launch until you allow it in System
  Settings → Privacy & Security → Open Anyway. Signing is planned for
  a future release (Windows via free SignPath Foundation once Abdullah
  applies; macOS needs the paid Apple Developer Program, which he
  declined for now).
- **No automatic updates yet** in the desktop app — new versions must
  be downloaded from GitHub Releases. The updater is deferred to
  v0.2.1 (there is no installed base to update in a first release).
- Windows (NSIS) and macOS (universal DMG) installers are built by CI
  only and have not been run on real machines yet; the Linux .deb was
  built and drive-tested here (compress with font subsetting in the
  packaged app: 12.7 KB → 3.2 KB, output file verified on disk). The
  AppImage bundle assembles but has not been launched anywhere yet (it
  needs FUSE; CI is the verifier).
- Previous 0.1.1 limitations still apply (monochrome subset emoji,
  Type 1 fonts not subsettable, no bookmarks/forms preservation, no
  target-size mode, no PWA).

## [0.1.1] - 2026-12-08

### Fixed

- **Compress could barely shrink font-heavy PDFs.** Smart mode only
  re-encoded plain JPEG images, so a file whose bulk was embedded fonts
  (e.g. a 3.8 MB CV that is 98% one full emoji font used for 4 glyphs)
  shrank to only 3.7 MB in every mode, while online tools reached ~69 KB.
  Smart mode now also subsets embedded fonts (TTF and CFF) to the glyphs
  actually shown, using HarfBuzz `hb-subset` compiled to wasm (lazy-loaded
  on first use, ~684 KB, fetched only when a font can actually shrink).
  The same CV now compresses to ~71 KB with text and emoji intact.
  Per-font rules keep the output safe: a font is left untouched — and the
  result says why — when it is Type 1, never used, shows a glyph with no
  text mapping, fails to subset, or would not get smaller. The subset is
  judged keep-if-smaller on the _stored_ bytes, so an already
  well-compressed small font is never made bigger.

### Added

- **Honest size breakdown in the compress result.** Every result now
  shows what the file is made of (fonts / images / pages and other
  content, with shares), one row per embedded font (before → after, or
  why it was left unchanged), and — when a file shrank by less than 5% —
  a plain-language explanation of which part dominates and why it could
  not shrink further.

### Known limitations (0.1.1)

- Subset colour fonts (emoji) render **monochrome** in the downloaded
  file: the wasm subsetter drops COLR/CPAL colour tables. The glyphs
  stay correct and selectable; only the colour is lost. Colour retention
  needs a custom COLR pruner or a newer HarfBuzz wasm build — follow-up
  work, not a different library (no other browser subsetter keeps COLR
  either). The result view flags every font this applies to.
- Type 1 font programs (`FontFile`) cannot be subset and are left
  untouched.
- Bookmarks/outlines are not preserved in merged or split output; the merge
  tool warns when a source file has an outline.
- Split does not preserve form fields or annotations.
- No OCR, e-signatures, form filling, Office conversion, target-size
  compression, or PWA — see `docs/06 - Future Proposals` (Drive) for the
  roadmap; target-size compression and PWA are planned for v1.1.
- Audio/tempo checks are not applicable to this project.

## [0.1.0] - 2026-12-07

The first public release: a fully client-side PDF toolbox. Files are processed
in your browser and never uploaded (see `PRIVACY.md`).

### Added

- **Merge** — add multiple PDFs (drag-drop or file picker), reorder files
  (drag, arrows, A–Z), per-file page ranges (`1-10, 14, 25-`) with live
  validation, rotate / delete / duplicate pages, custom output name.
- **Split** — by custom ranges, visual selection extract, one PDF per page
  (single ZIP download), every N pages, split at page numbers. Grid
  rotate/delete edits apply to split output too.
- **Compress** — two honest modes: Quick (lossless re-save + metadata strip)
  and Smart (hand-rolled RGB JPEG downsample / re-encode, keep-if-smaller).
  Low / Recommended (default) / Extreme presets; before → after size and
  % saved shown before download. A file is never returned larger than the
  original — if it cannot be made smaller, the app says so and offers the
  original instead.
- **Preview & Organize** — PDF.js thumbnail grid (lazy, IntersectionObserver),
  click-to-select, main canvas + text layer, zoom / navigation,
  drag-to-reorder / rotate / delete / duplicate, undo (Ctrl/Cmd+Z, depth 50).
- **File handling & privacy** — magic-byte validation, 50 MB per file /
  100 MB total caps (warning at 25–30 MB), encrypted-file password prompt
  (never a silent `ignoreEncryption` path), sequential processing in a Web
  Worker with staged progress + cancel, Blob-URL downloads with an iOS
  fallback, self-hosted assets + Content Security Policy. No uploads,
  accounts, or analytics.
- **Interface** — English (default) + Arabic with full RTL, light/dark/system
  theme, responsive (1440 / 768 / 390), WCAG 2.2 AA (axe scans in CI),
  keyboard-operable, `prefers-reduced-motion` respected.
- **Tests & CI** — Vitest 152/152 unit + component tests, Playwright E2E
  (Chromium) with axe scans, GitHub Actions CI on Node 22 (lint, typecheck,
  format, unit, E2E, build, report-only dependency audit).

### Known limitations (0.1.0)

- Bookmarks/outlines are not preserved in merged or split output; the merge
  tool warns when a source file has an outline.
- Split does not preserve form fields or annotations.
- No OCR, e-signatures, form filling, Office conversion, target-size
  compression, or PWA — see `docs/06 - Future Proposals` (Drive) for the
  roadmap; target-size compression and PWA are planned for v1.1.
- Audio/tempo checks are not applicable to this project.

[0.1.0]: https://github.com/aboudeif/pdf-toolbox/releases/tag/v0.1.0
