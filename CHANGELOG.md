# Changelog

All notable changes to PDF Toolbox will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
- **Tests & CI** — Vitest 151/151 unit + component tests, Playwright E2E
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
