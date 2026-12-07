/**
 * Page-range parser for the PDFsam convention: `1-3, 5, 8-`
 * (1-based, inclusive, open-ended with a trailing `-`).
 *
 * Used by merge ranges and split ranges alike — this is the single
 * implementation of the syntax.
 *
 * Returns 0-based page indices, deduplicated and sorted ascending, ready
 * for `copyPages()`. An empty / whitespace-only input selects all pages.
 */

export type ParsePageRangeResult =
  { ok: true; pages: number[] } | { ok: false; error: string };

function isDigits(text: string): boolean {
  return /^[0-9]+$/.test(text);
}

export function parsePageRange(
  input: string,
  pageCount: number,
): ParsePageRangeResult {
  if (pageCount < 1) {
    return { ok: false, error: "This file has no pages to select." };
  }
  const trimmed = input.trim();
  if (trimmed === "") {
    return { ok: true, pages: Array.from({ length: pageCount }, (_, i) => i) };
  }

  const rawParts = trimmed.split(",");
  // A single trailing comma is tolerated (`1-3,`); anything else empty is not.
  const parts =
    rawParts[rawParts.length - 1]?.trim() === ""
      ? rawParts.slice(0, -1)
      : rawParts;
  if (parts.length === 0) {
    return {
      ok: false,
      error: 'Enter at least one page, for example "1-3, 5".',
    };
  }

  const selected = new Set<number>();
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (part === "") {
      return {
        ok: false,
        error: 'Empty entries are not allowed. Check for ",," in the range.',
      };
    }
    if (part.startsWith("-")) {
      return {
        ok: false,
        error: `Invalid range "${part}". A range must start with a page number, for example "1-3".`,
      };
    }
    const dashIndex = part.indexOf("-");
    if (dashIndex === -1) {
      if (!isDigits(part)) {
        return {
          ok: false,
          error: `"${part}" is not a page number. Use numbers like "5".`,
        };
      }
      const page = Number(part);
      if (page === 0) {
        return {
          ok: false,
          error: 'Page numbers start at 1. "0" is not a valid page.',
        };
      }
      if (page > pageCount) {
        return {
          ok: false,
          error: `Page ${page} is out of range. This file has ${pageCount} page${pageCount === 1 ? "" : "s"}.`,
        };
      }
      selected.add(page - 1);
      continue;
    }

    const startText = part.slice(0, dashIndex).trim();
    const endText = part.slice(dashIndex + 1).trim();
    if (part.indexOf("-", dashIndex + 1) !== -1) {
      return {
        ok: false,
        error: `Invalid range "${part}". Use one dash per range, for example "2-5".`,
      };
    }
    if (!isDigits(startText)) {
      return {
        ok: false,
        error: `Invalid range "${part}". The start must be a page number, for example "2-5".`,
      };
    }
    const start = Number(startText);
    if (start === 0) {
      return {
        ok: false,
        error: 'Page numbers start at 1. "0" is not a valid page.',
      };
    }
    if (start > pageCount) {
      return {
        ok: false,
        error: `Page ${start} is out of range. This file has ${pageCount} page${pageCount === 1 ? "" : "s"}.`,
      };
    }
    // Open-ended: `8-` means "from 8 to the last page".
    const end = endText === "" ? pageCount : Number(endText);
    if (endText !== "" && !isDigits(endText)) {
      return {
        ok: false,
        error: `Invalid range "${part}". The end must be a page number, for example "2-5".`,
      };
    }
    if (end === 0) {
      return {
        ok: false,
        error: 'Page numbers start at 1. "0" is not a valid page.',
      };
    }
    if (end > pageCount) {
      return {
        ok: false,
        error: `Page ${end} is out of range. This file has ${pageCount} page${pageCount === 1 ? "" : "s"}.`,
      };
    }
    if (end < start) {
      return {
        ok: false,
        error: `Invalid range "${part}". The start page must come before the end page.`,
      };
    }
    for (let page = start; page <= end; page++) {
      selected.add(page - 1);
    }
  }

  if (selected.size === 0) {
    return {
      ok: false,
      error: 'Enter at least one page, for example "1-3, 5".',
    };
  }
  return { ok: true, pages: [...selected].sort((a, b) => a - b) };
}
