import { render, type RenderOptions } from "@testing-library/react";
import { vi } from "vitest";
import type { ReactElement } from "react";
import { FilesProvider } from "../features/files/store";
import { ThemeProvider } from "../app/theme";
import AppShell from "../app/AppShell";
import type {
  EngineOverrides,
  ParsePageRangeFn,
} from "../features/files/engine";
import type {
  ParsePageRangeResult,
  RangeError,
} from "../shared/range/parse";
import type { PdfWorkerClient } from "../lib/worker/client";
import "../shared/i18n/i18n";

/** Build a failure result; keeps the mock's error literals typed as {@link RangeError}. */
function rangeFail(error: RangeError): ParsePageRangeResult {
  return { error, ok: false };
}

/**
 * Faithful test double for the engine's page-range parser
 * (`1-3, 5, 8-`, 1-based, inclusive, open-ended). Mirrors the real parser's
 * semantics: an empty input selects all pages, results are deduplicated and
 * sorted ascending, and a single trailing comma is tolerated. Used only in
 * tests; the real parser lives in src/shared/range/parse.ts (engine stream).
 */
export const mockParsePageRange: ParsePageRangeFn = (input, pageCount) => {
  const trimmed = input.trim();
  if (trimmed === "") {
    return { ok: true, pages: Array.from({ length: pageCount }, (_, i) => i) };
  }
  const rawParts = trimmed.split(",");
  const parts =
    rawParts[rawParts.length - 1]?.trim() === ""
      ? rawParts.slice(0, -1)
      : rawParts;
  const selected = new Set<number>();
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (part === "") {
      return rangeFail({ key: "range.emptyEntry" });
    }
    const openEnded = part.match(/^(\d+)-$/);
    if (openEnded) {
      const start = Number(openEnded[1]);
      if (start < 1) {
        return rangeFail({ key: "range.zeroPage" });
      }
      if (start > pageCount) {
        return rangeFail({
          key: "range.outOfRange",
          values: { page: start, pageCount },
        });
      }
      for (let n = start; n <= pageCount; n++) {
        selected.add(n - 1);
      }
      continue;
    }
    const range = part.match(/^(\d+)-(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start < 1) {
        return rangeFail({ key: "range.zeroPage" });
      }
      if (end > pageCount) {
        return rangeFail({
          key: "range.outOfRange",
          values: { page: end, pageCount },
        });
      }
      if (start > end) {
        return rangeFail({ key: "range.reversed", values: { part } });
      }
      for (let n = start; n <= end; n++) {
        selected.add(n - 1);
      }
      continue;
    }
    if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n < 1) {
        return rangeFail({ key: "range.zeroPage" });
      }
      if (n > pageCount) {
        return rangeFail({
          key: "range.outOfRange",
          values: { page: n, pageCount },
        });
      }
      selected.add(n - 1);
      continue;
    }
    return rangeFail({ key: "range.notNumber", values: { part } });
  }
  return { ok: true, pages: [...selected].sort((a, b) => a - b) };
};

export interface MockClient {
  loadFile: ReturnType<typeof vi.fn>;
  merge: ReturnType<typeof vi.fn>;
  split: ReturnType<typeof vi.fn>;
  compress: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
}

export function createMockClient(
  overrides: Partial<MockClient> = {},
): MockClient {
  return {
    cancel: vi.fn(),
    compress: vi.fn(async () => ({
      afterBytes: 1200,
      beforeBytes: 2000,
      breakdownAfter: {
        fontsBytes: 100,
        fonts: [],
        imageCount: 1,
        imagesBytes: 700,
        otherBytes: 400,
        totalBytes: 1200,
      },
      breakdownBefore: {
        fontsBytes: 100,
        fonts: [],
        imageCount: 1,
        imagesBytes: 1500,
        otherBytes: 400,
        totalBytes: 2000,
      },
      fonts: [],
      imagesProcessed: 3,
      outputs: [{ bytes: new Uint8Array([1, 2, 3]), name: "a-compressed.pdf" }],
      skippedImages: 0,
      usedOriginal: false,
    })),
    dispose: vi.fn(),
    loadFile: vi.fn(async () => ({
      encrypted: false,
      hasForm: false,
      hasOutline: false,
      metadata: {},
      pageCount: 3,
    })),
    merge: vi.fn(async () => ({
      afterBytes: 900,
      beforeBytes: 1000,
      outputs: [{ bytes: new Uint8Array([1, 2, 3]), name: "a-merged.pdf" }],
    })),
    split: vi.fn(async () => ({
      afterBytes: 500,
      beforeBytes: 1000,
      outputs: [{ bytes: new Uint8Array([1]), name: "a-p1-2.pdf" }],
    })),
    ...overrides,
  };
}

export function createMockEngine(
  overrides: Partial<EngineOverrides> = {},
): EngineOverrides {
  const client = createMockClient();
  return {
    client: client as unknown as PdfWorkerClient,
    downloadBlob: vi.fn(),
    parsePageRange: mockParsePageRange,
    sanitizeFilename: vi.fn((name: string) => name),
    zipOutputs: vi.fn(() => ({
      bytes: new Uint8Array([9, 9, 9]),
      name: "split.zip",
    })),
    ...overrides,
  };
}

/** A minimal valid-looking PDF file for intake tests. */
export function pdfFile(name = "a.pdf", size = 1000): File {
  const header = new TextEncoder().encode("%PDF-1.7\n");
  const body = new Uint8Array(Math.max(size, header.length));
  body.set(header);
  return new File([body], name, { type: "application/pdf" });
}

/** A file that is not a PDF (fails the magic-byte check). */
export function notPdfFile(name = "evil.exe"): File {
  return new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], name, {
    type: "application/octet-stream",
  });
}

export function renderWithProviders(
  ui: ReactElement,
  engine: EngineOverrides = createMockEngine(),
  options: Omit<RenderOptions, "wrapper"> = {},
) {
  return render(ui, {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <FilesProvider engine={engine}>{children}</FilesProvider>
    ),
    ...options,
  });
}

/** Full app render (theme + files providers + shell) for shell-level tests. */
export function renderApp(
  engine: EngineOverrides = createMockEngine(),
  options: Omit<RenderOptions, "wrapper"> = {},
) {
  return render(<AppShell />, {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <ThemeProvider>
        <FilesProvider engine={engine}>{children}</FilesProvider>
      </ThemeProvider>
    ),
    ...options,
  });
}
