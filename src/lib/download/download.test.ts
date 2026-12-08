import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  downloadBlob,
  isIOS,
  OBJECT_URL_REVOKE_DELAY_MS,
  sanitizeFilename,
} from "./download";

// Tauri plugin doubles for the native save bridge. The real plugins are
// only dynamically imported when window.__TAURI__ is present.
const tauriMocks = vi.hoisted(() => {
  const save = vi.fn();
  const writeFile = vi.fn();
  return { save, writeFile };
});

vi.mock("@tauri-apps/plugin-dialog", () => ({ save: tauriMocks.save }));
vi.mock("@tauri-apps/plugin-fs", () => ({ writeFile: tauriMocks.writeFile }));

describe("sanitizeFilename", () => {
  it("keeps a normal .pdf name", () => {
    expect(sanitizeFilename("report-merged.pdf", "merged.pdf")).toBe(
      "report-merged.pdf",
    );
  });

  it("strips path separators and control characters", () => {
    expect(sanitizeFilename("../etc/passwd.pdf", "merged.pdf")).toBe(
      "etcpasswd.pdf",
    );
    expect(sanitizeFilename("a/b\\c.pdf", "merged.pdf")).toBe("abc.pdf");
    expect(sanitizeFilename("re\x00port.pdf", "merged.pdf")).toBe("report.pdf");
  });

  it("adds .pdf when the extension is missing", () => {
    expect(sanitizeFilename("report", "merged.pdf")).toBe("report.pdf");
  });

  it("keeps a .zip name for split downloads (no .pdf appended)", () => {
    expect(sanitizeFilename("ten-page-split.zip", "split-output.zip")).toBe(
      "ten-page-split.zip",
    );
  });

  it("falls back when nothing usable remains", () => {
    expect(sanitizeFilename("", "merged.pdf")).toBe("merged.pdf");
    expect(sanitizeFilename("///", "split-1.pdf")).toBe("split-1.pdf");
    expect(sanitizeFilename(".pdf", "merged.pdf")).toBe("merged.pdf");
  });
});

describe("isIOS", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("detects iPhone/iPad user agents", () => {
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 5,
    });
    expect(isIOS()).toBe(true);
  });

  it("detects iPadOS 13+ reporting as Mac with touch points", () => {
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)",
      platform: "MacIntel",
      maxTouchPoints: 5,
    });
    expect(isIOS()).toBe(true);
  });

  it("does not flag a desktop Mac without touch points", () => {
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)",
      platform: "MacIntel",
      maxTouchPoints: 0,
    });
    expect(isIOS()).toBe(false);
  });
});

describe("downloadBlob", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("clicks an anchor with the blob URL and revokes it after 60 s", () => {
    vi.useFakeTimers();
    const url = "blob:fake-url";
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn().mockReturnValue(url),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      platform: "Win32",
      maxTouchPoints: 0,
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    const bytes = new TextEncoder().encode("%PDF-1.7 fake");
    downloadBlob(bytes, "out.pdf");

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(OBJECT_URL_REVOKE_DELAY_MS);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
  });

  it("opens a new tab on iOS instead of clicking an anchor", () => {
    vi.useFakeTimers();
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn().mockReturnValue("blob:ios-url"),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      platform: "iPhone",
      maxTouchPoints: 5,
    });
    const openSpy = vi.fn();
    vi.stubGlobal("window", { open: openSpy, setTimeout });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    downloadBlob(new Uint8Array([1, 2, 3]), "out.pdf");
    expect(openSpy).toHaveBeenCalledWith("blob:ios-url", "_blank");
    expect(clickSpy).not.toHaveBeenCalled();
  });
});

describe("downloadBlob under Tauri", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (window as unknown as Record<string, unknown>).__TAURI__ = {};
  });

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__TAURI__;
  });

  it("saves via the native dialog + fs write with the PDF filter", async () => {
    tauriMocks.save.mockResolvedValue("/home/user/out.pdf");
    tauriMocks.writeFile.mockResolvedValue(undefined);
    const bytes = new Uint8Array([1, 2, 3]);
    await downloadBlob(bytes, "out.pdf");
    expect(tauriMocks.save).toHaveBeenCalledWith({
      defaultPath: "out.pdf",
      filters: [{ extensions: ["pdf"], name: "PDF document" }],
    });
    expect(tauriMocks.writeFile).toHaveBeenCalledWith(
      "/home/user/out.pdf",
      bytes,
    );
  });

  it("uses the ZIP filter for application/zip", async () => {
    tauriMocks.save.mockResolvedValue("/home/user/split.zip");
    tauriMocks.writeFile.mockResolvedValue(undefined);
    await downloadBlob(new Uint8Array([1]), "split.zip", "application/zip");
    expect(tauriMocks.save).toHaveBeenCalledWith({
      defaultPath: "split.zip",
      filters: [{ extensions: ["zip"], name: "ZIP archive" }],
    });
    expect(tauriMocks.writeFile).toHaveBeenCalledWith(
      "/home/user/split.zip",
      new Uint8Array([1]),
    );
  });

  it("returns silently on dialog cancel — no error, no file", async () => {
    tauriMocks.save.mockResolvedValue(null);
    await expect(
      downloadBlob(new Uint8Array([1]), "out.pdf"),
    ).resolves.toBeUndefined();
    expect(tauriMocks.writeFile).not.toHaveBeenCalled();
  });

  it("throws a clear error when the write fails", async () => {
    tauriMocks.save.mockResolvedValue("/home/user/out.pdf");
    tauriMocks.writeFile.mockRejectedValue(new Error("permission denied"));
    await expect(downloadBlob(new Uint8Array([1]), "out.pdf")).rejects.toThrow(
      'Could not save "out.pdf": permission denied',
    );
  });
});
