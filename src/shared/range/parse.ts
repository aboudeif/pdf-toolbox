/**
 * Page-range parser for the PDFsam convention: `1-3, 5, 8-`
 * (1-based, inclusive, open-ended with a trailing `-`).
 *
 * Used by merge ranges and split ranges alike — this is the single
 * implementation of the syntax.
 *
 * Returns 0-based page indices, deduplicated and sorted ascending, ready
 * for `copyPages()`. An empty / whitespace-only input selects all pages.
 *
 * Failures return a structured error (`{ key, values }`) instead of a
 * hardcoded English sentence: the UI translates the key through
 * react-i18next, so the message follows the active locale (EN/AR).
 * The engine (merge/split) only ever logs the key — it never shows the
 * raw message to the user.
 */

/**
 * Locale key for a range failure (keys live under `range.*` in the
 * locale files), plus the values the message interpolates.
 */
export interface RangeError {
  key:
    | "range.noPages"
    | "range.empty"
    | "range.emptyEntry"
    | "range.leadingDash"
    | "range.notNumber"
    | "range.zeroPage"
    | "range.outOfRange"
    | "range.tooManyDashes"
    | "range.badStart"
    | "range.badEnd"
    | "range.reversed";
  values?: Record<string, string | number>;
}

export type ParsePageRangeResult =
  | { ok: true; pages: number[] }
  | { ok: false; error: RangeError };

function isDigits(text: string): boolean {
  return /^[0-9]+$/.test(text);
}

function fail(
  key: RangeError["key"],
  values?: Record<string, string | number>,
): ParsePageRangeResult {
  return { ok: false, error: values === undefined ? { key } : { key, values } };
}

export function parsePageRange(
  input: string,
  pageCount: number,
): ParsePageRangeResult {
  if (pageCount < 1) {
    return fail("range.noPages");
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
    return fail("range.empty");
  }

  const selected = new Set<number>();
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (part === "") {
      return fail("range.emptyEntry");
    }
    if (part.startsWith("-")) {
      return fail("range.leadingDash", { part });
    }
    const dashIndex = part.indexOf("-");
    if (dashIndex === -1) {
      if (!isDigits(part)) {
        return fail("range.notNumber", { part });
      }
      const page = Number(part);
      if (page === 0) {
        return fail("range.zeroPage");
      }
      if (page > pageCount) {
        return fail("range.outOfRange", { page, pageCount });
      }
      selected.add(page - 1);
      continue;
    }

    const startText = part.slice(0, dashIndex).trim();
    const endText = part.slice(dashIndex + 1).trim();
    if (part.indexOf("-", dashIndex + 1) !== -1) {
      return fail("range.tooManyDashes", { part });
    }
    if (!isDigits(startText)) {
      return fail("range.badStart", { part });
    }
    const start = Number(startText);
    if (start === 0) {
      return fail("range.zeroPage");
    }
    if (start > pageCount) {
      return fail("range.outOfRange", { page: start, pageCount });
    }
    // Open-ended: `8-` means "from 8 to the last page".
    const end = endText === "" ? pageCount : Number(endText);
    if (endText !== "" && !isDigits(endText)) {
      return fail("range.badEnd", { part });
    }
    if (end === 0) {
      return fail("range.zeroPage");
    }
    if (end > pageCount) {
      return fail("range.outOfRange", { page: end, pageCount });
    }
    if (end < start) {
      return fail("range.reversed", { part });
    }
    for (let page = start; page <= end; page++) {
      selected.add(page - 1);
    }
  }

  if (selected.size === 0) {
    return fail("range.empty");
  }
  return { ok: true, pages: [...selected].sort((a, b) => a - b) };
}
