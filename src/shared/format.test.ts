import { describe, expect, it } from "vitest";
import { formatBytes, percentSaved } from "./format";

describe("formatBytes", () => {
  it("formats bytes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
  });

  it("formats kilobytes and megabytes with Western digits", () => {
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(2.5 * 1024 * 1024)).toBe("2.5 MB");
    expect(formatBytes(150 * 1024 * 1024)).toBe("150 MB");
  });

  it("handles invalid input defensively", () => {
    expect(formatBytes(Number.NaN)).toBe("0 B");
    expect(formatBytes(-5)).toBe("0 B");
  });
});

describe("percentSaved", () => {
  it("computes the saving", () => {
    expect(percentSaved(2000, 1200)).toBe(40);
    expect(percentSaved(1000, 999)).toBe(0);
  });

  it("returns 0 when the result is not smaller", () => {
    expect(percentSaved(1000, 1000)).toBe(0);
    expect(percentSaved(1000, 1500)).toBe(0);
    expect(percentSaved(0, 0)).toBe(0);
  });
});
