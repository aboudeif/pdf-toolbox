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

  it("has no axe violations on the compress screen", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<CompressTool />);
    await addFile(user);
    expect(await axe(container)).toHaveNoViolations();
  });
});
