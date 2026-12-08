/**
 * Preview engine — the ONLY module that imports pdfjs-dist.
 *
 * Rules enforced here:
 * - pdfjs-dist is lazy-loaded via dynamic import (never in the first paint).
 * - The worker URL is set via `?url` before any getDocument() call.
 * - Every getDocument() receives a `data.slice(0)` copy, because
 *   getDocument detaches the buffer.
 * - CMaps are self-hosted under public/cmaps/.
 *
 * Note on pdfjs-dist 6.5.438: the `isEvalSupported` option no longer exists
 * (the eval-based font path it guarded was removed — there is no eval to
 * disable, which is what CVE-2024-4367 was about). `page.render()` takes
 * the canvas element (not a 2D context), and cleanup is
 * `loadingTask.destroy()`, not `pdf.destroy()`.
 */
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type * as pdfjsTypes from "pdfjs-dist";

export interface PreviewDocument {
  numPages: number;
  renderThumbnail(
    pageIndex: number,
    scale?: number,
  ): Promise<HTMLCanvasElement>;
  renderPage(
    pageIndex: number,
    canvas: HTMLCanvasElement,
    scale: number,
  ): Promise<{ width: number; height: number }>;
  renderTextLayer(
    pageIndex: number,
    container: HTMLElement,
    scale: number,
  ): Promise<void>;
  getPageSize(pageIndex: number): Promise<{ width: number; height: number }>;
  getPageText(pageIndex: number): Promise<string>;
  destroy(): void;
}

type PdfjsLib = typeof pdfjsTypes;

/** Thumbnail render scale (doc 02: thumbnails are low-scale, 0.2–0.3). */
export const THUMBNAIL_SCALE = 0.25;

let pdfjsPromise: Promise<PdfjsLib> | null = null;
let workerConfigured = false;

function loadPdfjs(): Promise<PdfjsLib> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((lib) => {
      if (!workerConfigured) {
        lib.GlobalWorkerOptions.workerSrc = workerUrl;
        workerConfigured = true;
      }
      return lib;
    });
  }
  return pdfjsPromise;
}

export async function loadPreviewDocument(
  bytes: ArrayBuffer,
): Promise<PreviewDocument> {
  const pdfjsLib = await loadPdfjs();
  // getDocument detaches the buffer, so always hand it a copy.
  const bytesCopy = bytes.slice(0);
  const loadingTask = pdfjsLib.getDocument({
    // Relative to Vite's base (import.meta.env.BASE_URL): the app is
    // served from a custom scheme in the Tauri shell and may live under a
    // subpath on the web, where an absolute "/cmaps/" would 404.
    cMapUrl: `${import.meta.env.BASE_URL}cmaps/`,
    data: bytesCopy,
  });
  const pdf = await loadingTask.promise;

  let destroyed = false;
  const activeRenderTasks = new Set<pdfjsTypes.RenderTask>();

  async function getPage(pageIndex: number): Promise<pdfjsTypes.PDFPageProxy> {
    if (destroyed) {
      throw new Error("Preview document has been destroyed");
    }
    return pdf.getPage(pageIndex + 1);
  }

  return {
    get numPages() {
      return pdf.numPages;
    },

    async renderThumbnail(
      pageIndex: number,
      scale = THUMBNAIL_SCALE,
    ): Promise<HTMLCanvasElement> {
      const page = await getPage(pageIndex);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const renderTask = page.render({ canvas, viewport });
      activeRenderTasks.add(renderTask);
      try {
        await renderTask.promise;
      } finally {
        activeRenderTasks.delete(renderTask);
        page.cleanup();
      }
      return canvas;
    },

    async renderPage(
      pageIndex: number,
      canvas: HTMLCanvasElement,
      scale: number,
    ): Promise<{ width: number; height: number }> {
      const page = await getPage(pageIndex);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const renderTask = page.render({ canvas, viewport });
      activeRenderTasks.add(renderTask);
      try {
        await renderTask.promise;
      } finally {
        activeRenderTasks.delete(renderTask);
        page.cleanup();
      }
      return { height: canvas.height, width: canvas.width };
    },

    async renderTextLayer(
      pageIndex: number,
      container: HTMLElement,
      scale: number,
    ): Promise<void> {
      const page = await getPage(pageIndex);
      try {
        const viewport = page.getViewport({ scale });
        const textContent = await page.getTextContent();
        const textLayer = new pdfjsLib.TextLayer({
          container,
          textContentSource: textContent,
          viewport,
        });
        await textLayer.render();
      } finally {
        page.cleanup();
      }
    },

    async getPageSize(
      pageIndex: number,
    ): Promise<{ width: number; height: number }> {
      const page = await getPage(pageIndex);
      try {
        const viewport = page.getViewport({ scale: 1 });
        return { height: viewport.height, width: viewport.width };
      } finally {
        page.cleanup();
      }
    },

    async getPageText(pageIndex: number): Promise<string> {
      const page = await getPage(pageIndex);
      try {
        const textContent = await page.getTextContent();
        return textContent.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" ");
      } finally {
        page.cleanup();
      }
    },

    destroy(): void {
      destroyed = true;
      for (const task of activeRenderTasks) {
        task.cancel();
      }
      activeRenderTasks.clear();
      void loadingTask.destroy();
    },
  };
}
