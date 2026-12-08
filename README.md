# PDF Toolbox

**Merge, split, and compress PDFs fully in your browser — no uploads, no server.**

PDF Toolbox is a free, open-source web app that merges, splits, and compresses
PDF files entirely on your device. Your files are processed in your browser
and are never uploaded — closing the tab deletes them from memory. See
[`PRIVACY.md`](PRIVACY.md) for the full privacy statement and how to verify
this yourself in one minute.

## Features

### Merge

- Add multiple PDFs (drag-and-drop or file picker).
- Reorder files by drag, arrow buttons, or A–Z sort.
- Per-file page ranges (`1-10, 14, 25-`) with live validation.
- Rotate, delete, and duplicate pages in the thumbnail grid; undo with
  Ctrl/Cmd+Z.
- Custom output file name.
- Warns when a source file has a form or an outline (bookmarks are not
  preserved in merged output).

### Split

- By custom page ranges — one file per range.
- Extract visually selected pages into a single PDF.
- One PDF per page — delivered as a single ZIP.
- Every N pages, or split at page numbers (a new file starts at each listed
  page).
- Grid rotate/delete edits apply to split output too.
- Output names follow `<source>-p<first>-<last>.pdf`.

### Compress

Two honest modes — the app never returns a file larger than the original:

- **Quick** (Low preset) — lossless re-save + metadata strip.
- **Smart** (Recommended / Extreme presets) — hand-rolled RGB JPEG
  downsample and re-encode (Recommended: JPEG ~0.85, ~150 DPI; Extreme:
  JPEG ~0.70, ~72 DPI), keep-if-smaller, **plus embedded-font subsetting**:
  each font program is trimmed to the glyphs actually shown in the
  document (HarfBuzz `hb-subset`, lazy-loaded wasm). Fonts that cannot
  safely shrink are left untouched and the result says why.
- Before → after size and % saved are shown before you download, together
  with a breakdown of what the file is made of (fonts / images / pages
  and other content) and one row per font. If a file cannot be made
  smaller, the app says so and offers the original instead. Colour emoji
  become monochrome when their font is subset (the subsetter drops colour
  tables) — the result flags every font this applies to.

### Preview & Organize

- PDF.js thumbnail grid (lazy loading, only visible rows render).
- Click a thumbnail to open the main preview (canvas + text layer, zoom,
  page navigation).
- Drag-to-reorder, rotate, delete, duplicate, and undo (Ctrl/Cmd+Z, 50 steps).

### File handling & privacy

- Magic-byte validation (a renamed `.exe` is rejected); 50 MB per file /
  100 MB total caps with a warning at 25–30 MB.
- Encrypted PDFs prompt for a password (wrong password shows a clear error);
  the password lives only in tab memory and is never sent anywhere.
- Processing runs sequentially in a Web Worker with staged progress and
  cancel.
- Downloads are Blob URLs with an iOS fallback. No accounts, no analytics,
  no third-party requests at runtime; all assets are self-hosted and the
  page carries a Content Security Policy.

### Interface

- English (default) + Arabic with full RTL.
- Light / dark / system theme.
- Responsive (desktop, tablet, phone), WCAG 2.2 AA (axe scans in CI),
  keyboard-operable, `prefers-reduced-motion` respected.

## Screenshots

![Split tool — custom page ranges](screenshots/screenshot-01-split-custom-ranges.jpg)

_Split by custom page ranges._

![Compress result — 3.8 MB → 69.5 KB](screenshots/screenshot-02-compress-result.jpg)

_Compress result: 3.8 MB → 69.5 KB (98% saved), with a breakdown of what's
inside the file and per-font results._

## Desktop app (Windows, macOS, Linux)

PDF Toolbox is also available as a small desktop app — the same tool as
the web version, running fully offline on your computer. Your files
never leave your device.

### Download

Get the installer for your system from
[GitHub Releases](https://github.com/aboudeif/pdf-toolbox/releases)
(look for the latest `v0.2.x` release):

- **Windows:** `PDF.Toolbox_0.2.0_x64-setup.exe` (NSIS installer)
- **macOS:** `PDF.Toolbox_0.2.0_universal.dmg` (Apple Silicon + Intel in
  one file)
- **Linux:** `PDF.Toolbox_0.2.0_amd64.deb` (Debian/Ubuntu) or
  `PDF.Toolbox_0.2.0_amd64.AppImage` (any distro)

Verify any download against `SHA256SUMS.txt` in the same release.

### Install

**Windows** — Run the installer and follow the prompts. The app is not
code-signed yet, so Windows SmartScreen may show "Windows protected
your PC". Click **More info**, then **Run anyway**.

**macOS** — Open the `.dmg` and drag **PDF Toolbox** into
**Applications**. The app is not signed with an Apple Developer
certificate, so Gatekeeper blocks the first launch. This is expected —
the app is open source and its code is public.

1. Double-click **PDF Toolbox** in Applications. macOS shows: "Apple
   could not verify 'PDF Toolbox' is free of malware that may harm your
   Mac or compromise your privacy." Click **Done** — there is no Open
   button in this dialog. (On some macOS versions the message instead
   reads "PDF Toolbox.app is damaged and can't be opened." That is the
   same Gatekeeper block, not real damage.)
2. Open **System Settings → Privacy & Security**, scroll down to the
   **Security** section. Next to the message that PDF Toolbox was
   blocked, click **Open Anyway**. Do this within about an hour of the
   blocked launch — the button only appears after you have tried to
   launch the app once, and it disappears again if you wait too long
   (if it is gone, just try launching the app again).
3. Authenticate with your administrator password (or Touch ID) when
   asked.
4. Launch PDF Toolbox again from Finder. A second warning appears —
   click **Open Anyway**, then enter your administrator password again
   if asked.

You only need to do this once for each version you download. (On macOS
14 and earlier, the older shortcut still works: Control-click the app →
Open. Advanced users can instead strip the quarantine flag with:
`xattr -dr com.apple.quarantine /Applications/PDF\ Toolbox.app`.)

**Linux (.deb)** — Install with
`sudo apt install ./PDF\ Toolbox_0.2.0_amd64.deb` (or double-click it
in your file manager). It depends on `libwebkit2gtk-4.1-0` and
`libgtk-3-0`, which are installed automatically.

**Linux (AppImage)** — Make it executable
(`chmod +x "PDF.Toolbox_0.2.0_amd64.AppImage"`) and double-click it or
run it from a terminal. No installation needed.

### What the desktop app is (and isn't)

- The same merge / split / compress tools as the web app, with the same
  50 MB per-file / 100 MB total limits.
- Fully offline — no account, no uploads, no analytics. Files live
  only in memory while the app is open.
- Downloads use your system's native save dialog, so you choose exactly
  where each file goes.
- Drag PDF files straight onto the app window to add them.
- Automatic updates are not included in this release — check GitHub
  Releases for new versions.

## Out of scope (0.2.0)

OCR, e-signatures, form filling, Office conversion, bookmark preservation /
split-by-bookmarks, table of contents, target-size compression, and PWA.
Target-size compression and PWA are planned for v1.1 — see the Future
Proposals document (Drive) for the full roadmap.

## Running it

Requires **Node 22+** (Vitest 5 needs ≥ 22.12; Playwright 1.65 dropped
Node 20).

```bash
npm install
npm run dev        # Vite dev server
npm run build      # tsc + vite build (production output in dist/)
npm run preview    # serve the production build locally
```

Open the dev server or the preview URL in any modern browser. No backend,
no configuration, no account.

## Testing

```bash
npm run lint           # ESLint
npm run typecheck      # tsc -b (strict)
npm run format:check   # Prettier
npm test               # Vitest unit + component tests — 189/189
npm run test:e2e       # Playwright E2E (Chromium) — 35/35
npm run test:coverage  # Vitest with coverage
```

Test status at release (2026-12-08, verified locally and in CI):

- **Vitest: 189/189** (26 files) — engine (incl. font subsetting), worker,
  store, tools, preview, i18n, a11y smoke scans, desktop save bridge and
  drag-drop intake.
- **Playwright: 35/35** (8 spec files, Chromium) — merge, split, compress
  (incl. font subsetting in the real browser), errors, axe scans on all
  three tool screens, privacy (no requests leave localhost; merge works
  offline after intake), Arabic RTL + theme, relative-asset loading.
- **CI:** GitHub Actions on Node 22 — lint, typecheck, format, unit tests
  with coverage, E2E, build, and a report-only dependency audit.

## Privacy

Your files never leave your device. There is no backend, no account, no
analytics, and no third-party request at runtime. Read
[`PRIVACY.md`](PRIVACY.md) — including the 1-minute check you can run
yourself in DevTools to prove it.

## Built on

- [`@cantoo/pdf-lib`](https://github.com/cantoo/pdf-lib) 2.11.1 (MIT) —
  PDF creation and manipulation (merge, split, compress, metadata).
- [`pdfjs-dist`](https://github.com/mozilla/pdf.js) 6.5.438 (Apache-2.0) —
  PDF preview, thumbnails, and text layer.
- [`harfbuzzjs`](https://github.com/harfbuzz/harfbuzzjs) 1.6.4 (MIT) —
  HarfBuzz `hb-subset` compiled to wasm, for embedded-font subsetting in
  Smart compress (lazy-loaded; the subsetting logic is a small port of
  [`subset-font`](https://github.com/papandreou/subset-font) 2.10.0,
  BSD-3-Clause — see `src/lib/pdf/subsetCore.ts`).
- [`fflate`](https://github.com/101arrowz/fflate) 0.8.4 (MIT) — ZIP output.
- [Vite](https://vite.dev/) + [React](https://react.dev/) 19 +
  [TypeScript](https://www.typescriptlang.org/) (strict) +
  [Tailwind CSS](https://tailwindcss.com/) v4 + [shadcn/ui](https://ui.shadcn.com/)
  (Base UI primitives) + [Lucide](https://lucide.dev/) + [react-i18next](https://react.i18next.com/).

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md). Bug reports and pull requests are
welcome — please include the test counts for any change, and keep the
no-uploads privacy promise intact.

## Support

PDF Toolbox is free and open source — no account, no ads, no paid
features. If it saves you time, you can support the developer on
Patreon; the link will appear here (and in the app's footer) once it is
available.

## License

Apache License 2.0 — see [`LICENSE`](LICENSE). `@cantoo/pdf-lib` is MIT
licensed, `pdfjs-dist` is Apache-2.0 licensed, `harfbuzzjs` is MIT licensed
and `subset-font` is BSD-3-Clause licensed; all are third-party
dependencies with their own licenses (see "Built on" above).
