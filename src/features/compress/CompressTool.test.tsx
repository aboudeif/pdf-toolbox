import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import CompressTool from "./CompressTool";
import {
  createMockClient,
  createMockEngine,
  pdfFile,
  renderWithProviders,
} from "../../test/test-utils";
import type { PdfWorkerClient } from "../files/engine";

vi.mock("../../lib/preview", () => ({
  loadPreviewDocument: vi.fn(async () => ({
    destroy: vi.fn(),
    getPageSize: vi.fn(async () => ({ height: 120, width: 100 })),
    getPageText: vi.fn(async () => ""),
    numPages: 3,
    renderPage: vi.fn(async () => ({ height: 120, width: 100 })),
    renderTextLayer: vi.fn(async () => undefined),
    renderThumbnail: vi.fn(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 20;
      canvas.height = 25;
      return canvas;
    }),
  })),
}));

async function addFile(user: ReturnType<typeof userEvent.setup>) {
  const input = document.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  await user.upload(input, pdfFile("photo-book.pdf"));
  await screen.findAllByText("photo-book.pdf");
}

describe("CompressTool", () => {
  it("shows the three preset cards with Recommended selected by default", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CompressTool />);
    await addFile(user);

    const recommended = screen.getByRole("radio", { name: /Recommended/ });
    expect(recommended).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Low/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByRole("radio", { name: /Extreme/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("compresses and shows before/after sizes with the saving before download", async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<CompressTool />, engine);
    await addFile(user);

    await user.click(screen.getByRole("button", { name: "Compress PDF" }));
    await waitFor(() => {
      expect(client.compress).toHaveBeenCalled();
    });
    const job = client.compress.mock.calls[0]?.[0] as {
      preset: string;
      mode: string;
      jpegQuality: number;
      downsampleDpi: number;
    };
    expect(job.preset).toBe("recommended");
    expect(job.mode).toBe("smart");
    expect(job.jpegQuality).toBe(0.85);
    expect(job.downsampleDpi).toBe(150);

    expect(await screen.findByText("Result")).toBeInTheDocument();
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();
    expect(screen.getByText("1.2 KB")).toBeInTheDocument();
    expect(screen.getByText(/saved 40%/)).toBeInTheDocument();
    const downloadButton = screen.getByRole("button", {
      name: "Download compressed PDF",
    });
    await user.click(downloadButton);
    expect(engine.downloadBlob).toHaveBeenCalled();
  });

  it("maps Low to the quick mode", async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<CompressTool />, engine);
    await addFile(user);

    await user.click(screen.getByRole("radio", { name: /Low/ }));
    await user.click(screen.getByRole("button", { name: "Compress PDF" }));
    await waitFor(() => {
      expect(client.compress).toHaveBeenCalled();
    });
    const job = client.compress.mock.calls[0]?.[0] as {
      preset: string;
      mode: string;
    };
    expect(job.preset).toBe("low");
    expect(job.mode).toBe("quick");
  });

  it("says plainly when the file could not be made smaller", async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      compress: vi.fn(async () => ({
        afterBytes: 2000,
        beforeBytes: 2000,
        breakdownAfter: {
          fontsBytes: 0,
          fonts: [],
          imageCount: 0,
          imagesBytes: 0,
          otherBytes: 2000,
          totalBytes: 2000,
        },
        breakdownBefore: {
          fontsBytes: 0,
          fonts: [],
          imageCount: 0,
          imagesBytes: 0,
          otherBytes: 2000,
          totalBytes: 2000,
        },
        fonts: [],
        imagesProcessed: 0,
        outputs: [
          { bytes: new Uint8Array([1]), name: "photo-book-compressed.pdf" },
        ],
        skippedImages: 0,
        usedOriginal: true,
      })),
    });
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<CompressTool />, engine);
    await addFile(user);

    await user.click(screen.getByRole("button", { name: "Compress PDF" }));
    expect(
      await screen.findByText("This file could not be made smaller."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Download compressed PDF" }),
    ).not.toBeInTheDocument();
    const originalButton = screen.getByRole("button", {
      name: "Download the original instead",
    });
    await user.click(originalButton);
    expect(engine.downloadBlob).toHaveBeenCalled();
  });

  it("shows the size breakdown and per-font results", async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      compress: vi.fn(async () => ({
        afterBytes: 500,
        beforeBytes: 2000,
        breakdownAfter: {
          fontsBytes: 100,
          fonts: [
            {
              fontFileKind: "FontFile2",
              name: "SegoeUIEmoji",
              streamBytes: 100,
            },
          ],
          imageCount: 0,
          imagesBytes: 0,
          otherBytes: 400,
          totalBytes: 500,
        },
        breakdownBefore: {
          fontsBytes: 1600,
          fonts: [
            {
              fontFileKind: "FontFile2",
              name: "SegoeUIEmoji",
              streamBytes: 1600,
            },
          ],
          imageCount: 0,
          imagesBytes: 0,
          otherBytes: 400,
          totalBytes: 2000,
        },
        fonts: [
          {
            afterBytes: 100,
            beforeBytes: 1600,
            name: "SegoeUIEmoji",
            skipped: false,
          },
        ],
        imagesProcessed: 0,
        outputs: [
          { bytes: new Uint8Array([1]), name: "photo-book-compressed.pdf" },
        ],
        skippedImages: 0,
        usedOriginal: false,
      })),
    });
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<CompressTool />, engine);
    await addFile(user);

    await user.click(screen.getByRole("button", { name: "Compress PDF" }));
    expect(
      await screen.findByText("What's inside this file"),
    ).toBeInTheDocument();
    // "Fonts" appears twice: the breakdown row and the per-font list.
    expect(screen.getAllByText("Fonts")).toHaveLength(2);
    expect(
      screen.getByText(/SegoeUIEmoji: 1.6 KB → 100 B/),
    ).toBeInTheDocument();
  });

  it("says plainly when the file only shrank a little, and why", async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      compress: vi.fn(async () => ({
        afterBytes: 1950,
        beforeBytes: 2000,
        breakdownAfter: {
          fontsBytes: 1550,
          fonts: [],
          imageCount: 0,
          imagesBytes: 0,
          otherBytes: 400,
          totalBytes: 1950,
        },
        breakdownBefore: {
          fontsBytes: 1600,
          fonts: [],
          imageCount: 0,
          imagesBytes: 0,
          otherBytes: 400,
          totalBytes: 2000,
        },
        fonts: [
          {
            afterBytes: 1550,
            beforeBytes: 1600,
            name: "SegoeUIEmoji",
            skipped: false,
          },
        ],
        imagesProcessed: 0,
        outputs: [
          { bytes: new Uint8Array([1]), name: "photo-book-compressed.pdf" },
        ],
        skippedImages: 0,
        usedOriginal: false,
      })),
    });
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<CompressTool />, engine);
    await addFile(user);

    await user.click(screen.getByRole("button", { name: "Compress PDF" }));
    // 2000 → 1950 is 2.5% saved; percentSaved rounds to 3%.
    expect(await screen.findByText(/only shrank by 3%/)).toBeInTheDocument();
    expect(
      screen.getByText(/is embedded fonts that are already as small/),
    ).toBeInTheDocument();
  });

  it("has no axe violations on the compress screen", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CompressTool />);
    await addFile(user);
    expect(await axe(container)).toHaveNoViolations();
  });
});
