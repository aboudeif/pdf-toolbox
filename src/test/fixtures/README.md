# Test fixtures

- `generate.ts` — deterministic generator used by the unit tests. Builds
  small PDFs with @cantoo/pdf-lib and fixed literal text/page counts
  ("Page A-1", "Page B-1", "Page C-1" … "Page C-5"), pinned to
  2026-01-01T00:00:00Z. Tests assert against those fixed values
  independently; fixtures are never generated from the code under test.
- `pdf-text.ts` — test-only text extraction via the pdfjs-dist legacy Node
  build (pdf-lib cannot extract text).
- `generate-fixtures.mjs` — one-shot script that regenerates the checked-in
  binaries in `binary/` (see `binary/README.md`).
- `binary/` — checked-in edge-case PDFs (encrypted, image-only, rotated,
  malformed, real-world-style export).
