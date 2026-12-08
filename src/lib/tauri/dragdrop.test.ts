import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const onDragDropEvent = vi.fn();
  const readFile = vi.fn();
  const unlisten = vi.fn();
  return { onDragDropEvent, readFile, unlisten };
});

vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({ onDragDropEvent: mocks.onDragDropEvent }),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  readFile: mocks.readFile,
}));

import { listenForTauriFileDrops } from "./dragdrop";

type DropHandler = (event: {
  payload:
    | { paths: string[]; position: { x: number; y: number }; type: "drop" }
    | { paths: string[]; position: { x: number; y: number }; type: "enter" }
    | { position: { x: number; y: number }; type: "over" }
    | { type: "leave" };
}) => void;

function setTauri(): void {
  (window as unknown as Record<string, unknown>).__TAURI__ = {};
}

function clearTauri(): void {
  delete (window as unknown as Record<string, unknown>).__TAURI__;
}

describe("listenForTauriFileDrops", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.onDragDropEvent.mockResolvedValue(mocks.unlisten);
  });

  afterEach(() => {
    clearTauri();
  });

  it("does nothing in the web build (no Tauri global, no listener registered)", async () => {
    clearTauri();
    const onFiles = vi.fn();
    const unlisten = await listenForTauriFileDrops(onFiles);
    expect(mocks.onDragDropEvent).not.toHaveBeenCalled();
    expect(typeof unlisten).toBe("function");
    unlisten();
    expect(mocks.unlisten).not.toHaveBeenCalled();
  });

  it("reads dropped paths and feeds File objects into the intake path", async () => {
    setTauri();
    const onFiles = vi.fn();
    await listenForTauriFileDrops(onFiles);
    expect(mocks.onDragDropEvent).toHaveBeenCalledTimes(1);
    const handler = mocks.onDragDropEvent.mock.calls[0]?.[0] as DropHandler;
    const bytesA = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const bytesB = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    mocks.readFile.mockResolvedValueOnce(bytesA).mockResolvedValueOnce(bytesB);
    handler({
      payload: {
        paths: ["/home/user/report.pdf", "C:\\Users\\user\\notes.pdf"],
        position: { x: 10, y: 20 },
        type: "drop",
      },
    });
    await vi.waitFor(() => expect(onFiles).toHaveBeenCalledTimes(1));
    expect(mocks.readFile).toHaveBeenCalledWith("/home/user/report.pdf");
    expect(mocks.readFile).toHaveBeenCalledWith("C:\\Users\\user\\notes.pdf");
    const files = onFiles.mock.calls[0]?.[0] as File[];
    expect(files).toHaveLength(2);
    expect(files[0]?.name).toBe("report.pdf");
    expect(files[1]?.name).toBe("notes.pdf");
    expect(new Uint8Array(await files[0]!.arrayBuffer())).toEqual(bytesA);
    expect(new Uint8Array(await files[1]!.arrayBuffer())).toEqual(bytesB);
  });

  it("ignores non-drop drag events (enter/over/leave)", async () => {
    setTauri();
    const onFiles = vi.fn();
    await listenForTauriFileDrops(onFiles);
    const handler = mocks.onDragDropEvent.mock.calls[0]?.[0] as DropHandler;
    handler({
      payload: {
        paths: ["/home/user/report.pdf"],
        position: { x: 0, y: 0 },
        type: "enter",
      },
    });
    handler({ payload: { position: { x: 0, y: 0 }, type: "over" } });
    handler({ payload: { type: "leave" } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.readFile).not.toHaveBeenCalled();
    expect(onFiles).not.toHaveBeenCalled();
  });

  it("skips a path that cannot be read and still delivers the rest", async () => {
    setTauri();
    const onFiles = vi.fn();
    await listenForTauriFileDrops(onFiles);
    const handler = mocks.onDragDropEvent.mock.calls[0]?.[0] as DropHandler;
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    mocks.readFile
      .mockRejectedValueOnce(new Error("is a directory"))
      .mockResolvedValueOnce(bytes);
    handler({
      payload: {
        paths: ["/home/user/folder", "/home/user/report.pdf"],
        position: { x: 0, y: 0 },
        type: "drop",
      },
    });
    await vi.waitFor(() => expect(onFiles).toHaveBeenCalledTimes(1));
    const files = onFiles.mock.calls[0]?.[0] as File[];
    expect(files).toHaveLength(1);
    expect(files[0]?.name).toBe("report.pdf");
  });

  it("returns the native unlisten function", async () => {
    setTauri();
    const unlisten = await listenForTauriFileDrops(vi.fn());
    unlisten();
    expect(mocks.unlisten).toHaveBeenCalledTimes(1);
  });
});
