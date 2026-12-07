import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import MergeTool from "../merge/MergeTool";
import { pdfFile, renderWithProviders } from "../../test/test-utils";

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

describe("ThumbnailGrid", () => {
  it("renders one button per page with aria-labels", async () => {
    const user = userEvent.setup();
    renderWithProviders(<MergeTool />);
    await addFile(user);
    expect(screen.getByRole("button", { name: "Page 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Page 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Page 3" })).toBeInTheDocument();
  });

  it("selects on click and multi-selects with Ctrl-click", async () => {
    const user = userEvent.setup();
    renderWithProviders(<MergeTool />);
    await addFile(user);

    const page2 = screen.getByRole("button", { name: "Page 2" });
    await user.click(page2);
    expect(page2).toHaveAttribute("aria-pressed", "true");
    const page3 = screen.getByRole("button", { name: "Page 3" });
    await user.keyboard("{Control>}");
    await user.click(page3);
    await user.keyboard("{/Control}");
    expect(page2).toHaveAttribute("aria-pressed", "true");
    expect(page3).toHaveAttribute("aria-pressed", "true");
  });

  it("rotates a page from the hover controls", async () => {
    const user = userEvent.setup();
    renderWithProviders(<MergeTool />);
    await addFile(user);

    await user.click(screen.getByRole("button", { name: "Rotate page 1" }));
    const page1 = screen.getByRole("button", { name: "Page 1" });
    const canvas = page1.querySelector("canvas");
    expect(canvas?.style.transform).toBe("rotate(90deg)");
  });

  it("deletes a page and offers to restore it", async () => {
    const user = userEvent.setup();
    renderWithProviders(<MergeTool />);
    await addFile(user);

    await user.click(screen.getByRole("button", { name: "Delete page 2" }));
    expect(
      screen.getByRole("button", { name: "Restore page 2" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Deleted/)).toBeInTheDocument();
  });

  it("has no axe violations on the grid", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<MergeTool />);
    await addFile(user);
    expect(await axe(container)).toHaveNoViolations();
  });
});
