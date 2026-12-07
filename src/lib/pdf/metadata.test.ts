// @vitest-environment node
import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";

import { makePdf } from "../../test/fixtures/generate";
import { readMetadata, stripMetadata } from "./metadata";

async function loadForVerification(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { updateMetadata: false });
}

describe("readMetadata / stripMetadata", () => {
  it("round-trips metadata set on a generated PDF", async () => {
    const bytes = await makePdf([{ text: "Meta" }], {
      title: "My Title",
      author: "Author X",
    });
    const doc = await loadForVerification(bytes);
    const metadata = readMetadata(doc);
    expect(metadata.title).toBe("My Title");
    expect(metadata.author).toBe("Author X");
    expect(metadata.creationDate?.toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
  });

  it("strips every metadata entry so a re-load finds none", async () => {
    const bytes = await makePdf([{ text: "Meta" }], {
      title: "My Title",
      author: "Author X",
      creator: "Some App",
      producer: "Some Producer",
    });
    const doc = await loadForVerification(bytes);
    expect(readMetadata(doc).title).toBe("My Title");
    stripMetadata(doc);
    const stripped = await loadForVerification(
      await doc.save({ useObjectStreams: true }),
    );
    const metadata = readMetadata(stripped);
    expect(metadata.title).toBeUndefined();
    expect(metadata.author).toBeUndefined();
    expect(metadata.creator).toBeUndefined();
    expect(metadata.producer).toBeUndefined();
    expect(metadata.creationDate).toBeUndefined();
    expect(metadata.modificationDate).toBeUndefined();
  });

  it('documents the verified behavior: setTitle("") writes an empty string, not a removal', async () => {
    // This is why stripMetadata deletes info-dict entries directly instead
    // of calling the setters with ''.
    const bytes = await makePdf([{ text: "Meta" }], { title: "My Title" });
    const doc = await loadForVerification(bytes);
    doc.setTitle("");
    const reloaded = await loadForVerification(
      await doc.save({ useObjectStreams: true }),
    );
    expect(reloaded.getTitle()).toBe("");
  });

  it("is a no-op on a document whose info dict was already stripped", async () => {
    const bytes = await makePdf([{ text: "Meta" }], { title: "T" });
    const doc = await loadForVerification(bytes);
    stripMetadata(doc);
    stripMetadata(doc);
    const reloaded = await loadForVerification(
      await doc.save({ useObjectStreams: true }),
    );
    expect(readMetadata(reloaded).title).toBeUndefined();
  });
});
