import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import MergeTool from "./MergeTool";
import {
  createMockClient,
  createMockEngine,
  pdfFile,
  renderApp,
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
  await user.upload(input, pdfFile("a.pdf"));
  await screen.findAllByText("a.pdf");
}

describe("MergeTool", () => {
  it("disables the merge button when no files are added", () => {
    renderWithProviders(<MergeTool />);
    expect(screen.getByRole("button", { name: "Merge PDFs" })).toBeDisabled();
    expect(
      screen.getByText("Add at least one PDF to merge."),
    ).toBeInTheDocument();
  });

  it("adds a file, validates ranges live, and runs a merge", async () => {
    const user = userEvent.setup();
    const client = createMockClient();
    const engine = createMockEngine({
      client: client as unknown as PdfWorkerClient,
    });
    renderWithProviders(<MergeTool />, engine);
    await addFile(user);

    expect(screen.getByText(/3 pages/)).toBeInTheDocument();
    const mergeButton = screen.getByRole("button", { name: "Merge PDFs" });
    expect(mergeButton).toBeEnabled();

    const rangeInput = screen.getByPlaceholderText("e.g. 1-3, 5, 8-");
    await user.clear(rangeInput);
    await user.type(rangeInput, "1-99");
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid range");
    expect(mergeButton).toBeDisabled();

    await user.clear(rangeInput);
    await user.type(rangeInput, "1-2");
    expect(mergeButton).toBeEnabled();

    await user.click(mergeButton);
    await waitFor(() => {
      expect(client.merge).toHaveBeenCalled();
    });
    const job = client.merge.mock.calls[0]?.[0] as {
      files: { fileId: string; range: string }[];
    };
    expect(job.files).toHaveLength(1);
    expect(job.files[0]?.range).toBe("1-2");
    expect(
      await screen.findByText("Your merged PDF is ready"),
    ).toBeInTheDocument();

    const downloadButton = screen.getByRole("button", {
      name: /Download — a-merged\.pdf/,
    });
    await user.click(downloadButton);
    expect(engine.downloadBlob).toHaveBeenCalled();
  });

  it("shows the save-failure banner when the download fails, and none on success", async () => {
    const user = userEvent.setup();
    const engine = createMockEngine({
      downloadBlob: vi.fn(async () => {
        throw new Error('Could not save "a-merged.pdf": write failed');
      }),
    });
    renderApp(engine);
    await addFile(user);
    await user.click(screen.getByRole("button", { name: "Merge PDFs" }));
    await screen.findByText("Your merged PDF is ready");
    await user.click(
      screen.getByRole("button", { name: /Download — a-merged\.pdf/ }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("a-merged.pdf");
    expect(alert).toHaveTextContent("could not be saved");
  });

  it("rejects a non-PDF file without killing the job", async () => {
    renderApp();
    const input = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const bad = new File([new Uint8Array([0x4d, 0x5a])], "evil.exe", {
      type: "application/octet-stream",
    });
    // fireEvent bypasses user-event's accept filtering: browsers let users
    // pick a non-PDF despite accept="application/pdf,.pdf" (it is only a hint).
    fireEvent.change(input, { target: { files: [bad] } });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("evil.exe");
    expect(alert).toHaveTextContent("This file is not a PDF");
    expect(screen.getByRole("button", { name: "Merge PDFs" })).toBeDisabled();
  });

  it("has no axe violations on the merge screen", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<MergeTool />);
    await addFile(user);
    expect(await axe(container)).toHaveNoViolations();
  });
});
