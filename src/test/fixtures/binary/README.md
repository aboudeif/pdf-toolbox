# Checked-in binary fixtures

Small edge-case PDFs that generated fixtures cannot produce. Each is under
100 KB; the directory totals under 1 MB. Regenerate with:

```sh
node src/test/fixtures/generate-fixtures.mjs
```

(requires `/tmp/photo.jpg`, an 800×600 JPEG, for `image-only.pdf`).

| File                    | What it is                                                                      | Notes                                                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `encrypted.pdf`         | 1-page PDF, AES-256, user password **`test123`** (owner password `owner123`)    | Test-only throwaway password, recorded here on purpose. Correct password opens it; wrong password must fail.                                                                      |
| `image-only.pdf`        | 1 page, one full-page JPEG image, no text                                       | Exercises Smart compress (real DCTDecode stream) and the scanned-PDF case (no extractable text).                                                                                  |
| `png-image.pdf`         | 1 page, one full-page PNG (FlateDecode) image, no text                          | Smart compress must skip it — only DCTDecode JPEGs are re-encoded.                                                                                                                |
| `rotated.pdf`           | 2 pages; page 1 rotated 90°, page 2 normal                                      | Rotation is preserved through load; merge rotation edits compose with it.                                                                                                         |
| `malformed.pdf`         | Valid `%PDF-` header, garbage body                                              | Passes the magic-byte check but `getPageCount()` throws. NOTE: plain truncation does not work as a malformed fixture — the fork's truncated-PDF recovery loads even 5% of a file. |
| `real-world-export.pdf` | 4 pages, mixed fonts, headings, table grid, footer, metadata, A4 + Letter sizes | Stands in for a word-processor export: structure-heavy, multi-size input.                                                                                                         |

Generated fixtures (the primary test input) live in `../generate.ts`:
2-page + 1-page + 5-page PDFs with the known texts "Page A-1", "Page B-1",
"Page C-1" … "Page C-5", pinned to 2026-01-01T00:00:00Z.
