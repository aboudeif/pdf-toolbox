// @vitest-environment node
import { describe, expect, it } from "vitest";

import { parsePageRange } from "./parse";

describe("parsePageRange", () => {
  it("empty input selects all pages", () => {
    expect(parsePageRange("", 3)).toEqual({ ok: true, pages: [0, 1, 2] });
    expect(parsePageRange("   ", 3)).toEqual({ ok: true, pages: [0, 1, 2] });
  });

  it("parses single pages, ranges, and open-ended ranges", () => {
    expect(parsePageRange("1-3, 5, 8-", 10)).toEqual({
      ok: true,
      pages: [0, 1, 2, 4, 7, 8, 9],
    });
    expect(parsePageRange("2-2", 5)).toEqual({ ok: true, pages: [1] });
    expect(parsePageRange("8-", 8)).toEqual({ ok: true, pages: [7] });
  });

  it("tolerates spaces and a trailing comma", () => {
    expect(parsePageRange("1 - 3 , 5", 5)).toEqual({
      ok: true,
      pages: [0, 1, 2, 4],
    });
    expect(parsePageRange("1-3,", 5)).toEqual({ ok: true, pages: [0, 1, 2] });
  });

  it("deduplicates and sorts overlapping ranges", () => {
    expect(parsePageRange("1-3, 2, 3-5", 5)).toEqual({
      ok: true,
      pages: [0, 1, 2, 3, 4],
    });
    expect(parsePageRange("5, 1", 5)).toEqual({ ok: true, pages: [0, 4] });
  });

  it("rejects page 0", () => {
    const result = parsePageRange("0", 3);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toEqual({ key: "range.zeroPage" });
    expect(parsePageRange("0-2", 3).ok).toBe(false);
  });

  it("rejects reversed ranges", () => {
    const result = parsePageRange("5-2", 5);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.error).toEqual({
        key: "range.reversed",
        values: { part: "5-2" },
      });
  });

  it("rejects out-of-range pages", () => {
    const result = parsePageRange("1-999", 3);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.error).toEqual({
        key: "range.outOfRange",
        values: { page: 999, pageCount: 3 },
      });
    expect(parsePageRange("4", 3).ok).toBe(false);
    expect(parsePageRange("3-", 3)).toEqual({ ok: true, pages: [2] });
  });

  it("rejects empty entries and double commas", () => {
    expect(parsePageRange(",,", 3).ok).toBe(false);
    expect(parsePageRange("1,,2", 3).ok).toBe(false);
    expect(parsePageRange(",", 3).ok).toBe(false);
  });

  it("rejects non-numeric input", () => {
    expect(parsePageRange("a", 3).ok).toBe(false);
    expect(parsePageRange("1-b", 3).ok).toBe(false);
    expect(parsePageRange("1-2-3", 3).ok).toBe(false);
  });

  it("rejects ranges that do not start with a page number", () => {
    expect(parsePageRange("-3", 5).ok).toBe(false);
  });

  it("rejects selection from a file with no pages", () => {
    expect(parsePageRange("1", 0).ok).toBe(false);
  });
});
