# Contributing to PDF Toolbox

Thanks for considering a contribution. PDF Toolbox is an open-source,
client-side PDF merge / split / compress app — files are processed in the
browser and never uploaded. Please keep it that way.

## Ground rules

- **No uploads, no backend, no analytics.** Any change that sends file
  content (or file metadata beyond what the browser already sends for the
  page itself) anywhere off-device needs discussion in an issue first.
- **No secrets in the repo.** There is no server config and no API key in
  this project; keep it that way.
- **Tests are mandatory.** Bug fixes come with a regression test; new
  features come with unit/component tests and, for user-visible flows,
  a Playwright spec. Never claim tests passed unless you actually ran them.
- **Accessibility is a feature.** New controls must be keyboard-operable,
  have accessible names, and pass the axe scans (`npm run test:e2e` includes
  them). Respect `prefers-reduced-motion`.
- **i18n.** User-visible strings go in `src/shared/i18n/locales/en/translation.json`
  and `src/shared/i18n/locales/ar/translation.json` — never hardcode UI text
  in a component. English is the default language; Arabic is full RTL.

## Development setup

Requires **Node 22+** (Vitest 5 needs ≥ 22.12; Playwright 1.65 dropped
Node 20).

```bash
npm install
npm run dev        # Vite dev server
npm run build      # tsc + vite build (production output in dist/)
npm run preview    # serve the production build locally
```

## Checks (all must pass before a PR)

```bash
npm run lint           # ESLint
npm run typecheck      # tsc -b (strict)
npm run format:check   # Prettier — run `npm run format` to fix
npm test               # Vitest unit + component tests
npm run test:e2e       # Playwright E2E (Chromium) — builds + previews first
npm run test:coverage  # Vitest with coverage
```

CI runs the same gates on Node 22 (see `.github/workflows/ci.yml`).

## Project layout

- `src/lib/pdf/` — the PDF engine (merge, split, compress, load, metadata,
  zip). Pure functions; no React, no DOM.
- `src/lib/worker/` — the Web Worker protocol (client / handler / worker).
  All engine jobs run here, sequentially, with staged progress + cancel.
- `src/lib/preview/` — the only module that touches pdfjs-dist.
- `src/features/files/` — file intake, validation, the central store, shared
  controls (ranges, file list, password dialog).
- `src/features/{merge,split,compress}/` — the three tools.
- `src/features/preview/` — thumbnail grid + main preview.
- `src/app/` — shell, theme, header/footer.
- `src/shared/` — i18n, range parser, formatting, shared UI.
- `src/test/fixtures/` — PDF fixtures (programmatic + checked-in binaries).

## How to contribute

1. Open an issue describing the change (bug, feature, or docs) before large
   work, so direction can be agreed.
2. Fork the repo, create a branch from `main`, make focused commits.
3. Run the full check list above; include the test counts in the PR
   description.
4. Update the docs that the change affects: `README.md`, `CHANGELOG.md`
   (under `[Unreleased]`), and the matching Drive doc if the change alters
   scope or architecture.
5. Open a pull request against `main`.

## License

By contributing, you agree that your contributions will be licensed under
the Apache License 2.0 (see `LICENSE`). Note that `@cantoo/pdf-lib` (MIT)
and `pdfjs-dist` (Apache-2.0) are third-party dependencies with their own
licenses — see `README.md` for the full attribution.
