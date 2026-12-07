import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadBlob, isIOS, sanitizeFilename } from "./download";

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
    vi.advanceTimersByTime(60_000);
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
