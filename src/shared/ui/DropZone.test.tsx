import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DropZone from "./DropZone";
import "../i18n/i18n";

describe("DropZone", () => {
  it("renders the drop hint and browse button", () => {
    render(<DropZone onFiles={() => undefined} />);
    expect(screen.getByText("Drop PDF files here")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Browse files" }),
    ).toBeInTheDocument();
  });

  it("calls onFiles with picked files", async () => {
    const onFiles = vi.fn();
    const user = userEvent.setup();
    render(<DropZone onFiles={onFiles} />);
    const file = new File(["%PDF-1.7"], "a.pdf", { type: "application/pdf" });
    const input = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    await user.upload(input, file);
    expect(onFiles).toHaveBeenCalledWith([file]);
  });

  it("calls onFiles with dropped files", () => {
    const onFiles = vi.fn();
    render(<DropZone onFiles={onFiles} />);
    const file = new File(["%PDF-1.7"], "a.pdf", { type: "application/pdf" });
    const zone = screen.getByTestId("drop-zone");
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(onFiles).toHaveBeenCalledWith([file]);
  });

  it("shows the dragging state while dragging over", () => {
    render(<DropZone onFiles={() => undefined} />);
    const zone = screen.getByTestId("drop-zone");
    fireEvent.dragOver(zone, { dataTransfer: { files: [] } });
    expect(screen.getByText("Release to add your PDFs")).toBeInTheDocument();
  });

  it("disables the browse button when disabled", () => {
    render(<DropZone onFiles={() => undefined} disabled />);
    expect(screen.getByRole("button", { name: "Browse files" })).toBeDisabled();
  });

  it("ignores DOM drops under Tauri — the native listener owns drops there", () => {
    (window as unknown as Record<string, unknown>).__TAURI__ = {};
    try {
      const onFiles = vi.fn();
      render(<DropZone onFiles={onFiles} />);
      const file = new File(["%PDF-1.7"], "a.pdf", {
        type: "application/pdf",
      });
      const zone = screen.getByTestId("drop-zone");
      fireEvent.drop(zone, { dataTransfer: { files: [file] } });
      expect(onFiles).not.toHaveBeenCalled();
    } finally {
      delete (window as unknown as Record<string, unknown>).__TAURI__;
    }
  });

  it("still offers the file picker under Tauri", async () => {
    (window as unknown as Record<string, unknown>).__TAURI__ = {};
    try {
      const onFiles = vi.fn();
      const user = userEvent.setup();
      render(<DropZone onFiles={onFiles} />);
      const file = new File(["%PDF-1.7"], "a.pdf", {
        type: "application/pdf",
      });
      const input = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      await user.upload(input, file);
      expect(onFiles).toHaveBeenCalledWith([file]);
    } finally {
      delete (window as unknown as Record<string, unknown>).__TAURI__;
    }
  });
});
