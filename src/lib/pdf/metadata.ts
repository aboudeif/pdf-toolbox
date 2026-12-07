/**
 * Metadata helpers for @cantoo/pdf-lib documents.
 *
 * Verified against @cantoo/pdf-lib 2.11.1 (2026-12-07): calling
 * `setTitle('')` (and friends) does NOT remove the entry — it writes an
 * empty string, which readers still show. Stripping therefore deletes the
 * entries from the info dictionary directly. Deletion survives `save()`:
 * a re-loaded document reports `getTitle()` / `getProducer()` /
 * `getCreationDate()` / `getModificationDate()` as `undefined`.
 */

import { PDFDict, PDFDocument, PDFName } from "@cantoo/pdf-lib";

import type { PdfMetadata } from "./types";

const STRIPPABLE_KEYS = [
  "Title",
  "Author",
  "Subject",
  "Keywords",
  "Creator",
  "Producer",
  "CreationDate",
  "ModDate",
] as const;

export function readMetadata(doc: PDFDocument): PdfMetadata {
  return {
    title: doc.getTitle(),
    author: doc.getAuthor(),
    subject: doc.getSubject(),
    keywords: doc.getKeywords(),
    creator: doc.getCreator(),
    producer: doc.getProducer(),
    creationDate: doc.getCreationDate(),
    modificationDate: doc.getModificationDate(),
  };
}

function getInfoDict(doc: PDFDocument): PDFDict | undefined {
  const infoRef = doc.context.trailerInfo.Info;
  if (!infoRef) return undefined;
  const info = doc.context.lookup(infoRef);
  return info instanceof PDFDict ? info : undefined;
}

/**
 * Remove every metadata entry from the document's info dictionary
 * (title, author, subject, keywords, creator, producer, creation and
 * modification dates). A document with no info dictionary is a no-op.
 */
export function stripMetadata(doc: PDFDocument): void {
  const info = getInfoDict(doc);
  if (!info) return;
  for (const key of STRIPPABLE_KEYS) {
    info.delete(PDFName.of(key));
  }
}
