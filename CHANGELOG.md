# Changelog

All notable changes to PDF Toolbox will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
