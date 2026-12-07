import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import SplitTool from "./SplitTool";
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
  await user.upload(input, pdfFile("report.pdf"));
  await screen.findAllByText("report.pdf");
}

describe("SplitTool", () => {
  it("disables the split button when no files are added", () => {
    renderWithProviders(<SplitTool />);
    expect(screen.getByRole("button", { name: "Split PDF" })).toBeDisabled();
  });

  it("splits by custom ranges", async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<SplitTool />, engine);
    await addFile(user);

    const rangeInput = screen.getByPlaceholderText("e.g. 1-3, 5, 8-");
    await user.type(rangeInput, "1-2");
    await user.click(screen.getByRole("button", { name: "Split PDF" }));
    await waitFor(() => {
      expect(client.split).toHaveBeenCalled();
    });
    const job = client.split.mock.calls[0]?.[0] as {
      mode: string;
      ranges: string[];
    };
    expect(job.mode).toBe("ranges");
    expect(job.ranges).toEqual(["1-2"]);
    expect(
      await screen.findByText("Your split files are ready"),
    ).toBeInTheDocument();
  });

  it("adds a second range and splits into two outputs", async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<SplitTool />, engine);
    await addFile(user);

    const firstRange = screen.getByPlaceholderText("e.g. 1-3, 5, 8-");
    await user.type(firstRange, "1-2");
    await user.click(screen.getByRole("button", { name: "Add range" }));
    const inputs = screen.getAllByPlaceholderText("e.g. 1-3, 5, 8-");
    expect(inputs).toHaveLength(2);
    await user.type(inputs[1] as HTMLInputElement, "3");
    await user.click(screen.getByRole("button", { name: "Split PDF" }));
    await waitFor(() => {
      expect(client.split).toHaveBeenCalled();
    });
    const job = client.split.mock.calls[0]?.[0] as { ranges: string[] };
    expect(job.ranges).toEqual(["1-2", "3"]);
  });

  it("splits one file per page from the mode tab", async () => {
    const user = userEvent.setup();
    const client = createMockClient({
      split: vi.fn(async () => ({
        afterBytes: 300,
        beforeBytes: 1000,
        outputs: [
          { bytes: new Uint8Array([1]), name: "report-p1.pdf" },
          { bytes: new Uint8Array([1]), name: "report-p2.pdf" },
          { bytes: new Uint8Array([1]), name: "report-p3.pdf" },
        ],
      })),
    });
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<SplitTool />, engine);
    await addFile(user);

    await user.click(screen.getByRole("tab", { name: "One file per page" }));
    expect(screen.getByText(/single ZIP file/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Split PDF" }));
    await waitFor(() => {
      expect(client.split).toHaveBeenCalled();
    });
    const job = client.split.mock.calls[0]?.[0] as { mode: string };
    expect(job.mode).toBe("perPage");
    expect(
      await screen.findByRole("button", { name: "Download ZIP" }),
    ).toBeInTheDocument();
  });

  it("extracts the visually selected pages", async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<SplitTool />, engine);
    await addFile(user);

    await user.click(screen.getByRole("tab", { name: "Extract selection" }));
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    await user.click(screen.getByRole("button", { name: "Split PDF" }));
    await waitFor(() => {
      expect(client.split).toHaveBeenCalled();
    });
    const job = client.split.mock.calls[0]?.[0] as {
      mode: string;
      pages: number[];
    };
    expect(job.mode).toBe("extract");
    expect(job.pages).toEqual([1]);
  });

  it("validates the every-N input", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SplitTool />);
    await addFile(user);

    await user.click(screen.getByRole("tab", { name: "Every N pages" }));
    const input = screen.getByLabelText("Pages per file");
    await user.clear(input);
    await user.type(input, "0");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Enter a number of 1 or more.",
    );
    expect(screen.getByRole("button", { name: "Split PDF" })).toBeDisabled();
  });

  it("has no axe violations on the split screen", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<SplitTool />);
    await addFile(user);
    expect(await axe(container)).toHaveNoViolations();
  });
});
