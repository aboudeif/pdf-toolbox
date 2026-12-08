import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const renderTask = { cancel: vi.fn(), promise: Promise.resolve() };
  const page = {
    cleanup: vi.fn(),
    getTextContent: vi.fn(async () => ({
      items: [{ str: "Hello" }, { str: "world" }],
    })),
    getViewport: vi.fn(({ scale }: { scale: number }) => ({
      height: 100 * scale,
      width: 80 * scale,
    })),
    render: vi.fn(() => renderTask),
  };
  const pdf = {
    destroy: vi.fn(async () => undefined),
    getPage: vi.fn(async () => page),
    numPages: 5,
  };
  const loadingTask = {
    destroy: vi.fn(() => Promise.resolve()),
    promise: Promise.resolve(pdf),
  };
  const getDocument = vi.fn((params: { data: ArrayBuffer }) => {
    void params;
    return loadingTask;
  });
  const TextLayer = vi.fn(function TextLayerMock() {
    return { render: vi.fn(async () => undefined) };
  });
  return { getDocument, loadingTask, page, pdf, renderTask, TextLayer };
});

vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  TextLayer: mocks.TextLayer,
  getDocument: mocks.getDocument,
}));

import { loadPreviewDocument } from "./index";

function makeBytes(): ArrayBuffer {
  const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
  return bytes.buffer;
}

describe("loadPreviewDocument", () => {
  beforeEach(() => {
    // The built app runs with base './', so BASE_URL is "./" there.
    // Vitest itself serves tests with BASE_URL "/", so pin it here to
    // assert the relative path the real build produces.
    vi.stubEnv("BASE_URL", "./");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("passes a copy of the bytes and the self-hosted CMaps", async () => {
    const bytes = makeBytes();
    const doc = await loadPreviewDocument(bytes);
    expect(doc.numPages).toBe(5);
    expect(mocks.getDocument).toHaveBeenCalledWith(
      // Relative to Vite's base ("./" in the test run, via vite.config.ts).
      expect.objectContaining({ cMapUrl: "./cmaps/" }),
    );
    const firstCall = mocks.getDocument.mock.calls[0];
    if (!firstCall) {
      throw new Error("getDocument was not called");
    }
    const passedData = firstCall[0].data as ArrayBuffer;
    expect(passedData).not.toBe(bytes);
    expect(new Uint8Array(passedData)).toEqual(new Uint8Array(bytes));
    doc.destroy();
  });

  it("renders a thumbnail and cleans the page up afterwards", async () => {
    const doc = await loadPreviewDocument(makeBytes());
    const canvas = await doc.renderThumbnail(2, 0.25);
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(canvas.width).toBe(20);
    expect(mocks.page.render).toHaveBeenCalled();
    expect(mocks.page.cleanup).toHaveBeenCalled();
    doc.destroy();
  });

  it("extracts page text", async () => {
    const doc = await loadPreviewDocument(makeBytes());
    await expect(doc.getPageText(0)).resolves.toBe("Hello world");
    doc.destroy();
  });

  it("renders a text layer over the page", async () => {
    const doc = await loadPreviewDocument(makeBytes());
    const container = document.createElement("div");
    await doc.renderTextLayer(0, container, 1);
    expect(mocks.TextLayer).toHaveBeenCalledWith(
      expect.objectContaining({
        container,
        textContentSource: expect.anything(),
      }),
    );
    doc.destroy();
  });

  it("destroys the document on close", async () => {
    const doc = await loadPreviewDocument(makeBytes());
    doc.destroy();
    expect(mocks.loadingTask.destroy).toHaveBeenCalled();
  });
});
