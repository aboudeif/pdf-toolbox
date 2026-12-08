/**
 * Stream filter names (a PDF stream's `/Filter` entry): shared by the
 * Smart compress image collection and the font subsetter, which used to
 * carry identical copies of this helper.
 */

import { PDFArray, PDFDict, PDFName } from "@cantoo/pdf-lib";

/** Filter names of a stream dict, e.g. `["FlateDecode"]` or `[]`. */
export function filterNames(dict: PDFDict): string[] {
  const filter = dict.lookup(PDFName.of("Filter"));
  if (filter instanceof PDFName) return [filter.asString()];
  if (filter instanceof PDFArray) {
    return filter
      .asArray()
      .filter((entry): entry is PDFName => entry instanceof PDFName)
      .map((entry) => entry.asString());
  }
  return [];
}
