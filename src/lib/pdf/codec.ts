/**
 * Image codec for Smart compress: JPEG decode → downscale → JPEG re-encode.
 *
 * The real implementation needs `createImageBitmap` and `<canvas>`, which
 * exist only in a browser, so it lives behind this injectable interface.
 * Vitest runs in a Node environment where those APIs do not exist; tests
 * inject a stub codec instead. The worker always passes the DOM codec.
 */

export interface ImageCodec {
  /**
   * Decode JPEG bytes, scale to the target size, and re-encode as JPEG at
   * the given quality (0–1). Returns `null` when the image cannot be
   * decoded or re-encoded — the caller keeps the original bytes.
   */
  reencode(
    jpegBytes: Uint8Array,
    targetWidth: number,
    targetHeight: number,
    quality: number,
  ): Promise<Uint8Array | null>;
}

/**
 * Target pixel size for an image shown at up to a full page wide.
 *
 * The effective DPI of an image displayed across `pageWidthPoints` is
 * `width / (pageWidthPoints / 72)`. That is a lower bound on its true DPI
 * (images displayed smaller than full-page are denser), so capping at the
 * full-page width downscales conservatively: quality is preserved, savings
 * may be smaller than a placement-aware calculation would give. Images
 * already at or below the target DPI are left at their original size.
 */
export function computeTargetSize(
  imageWidth: number,
  imageHeight: number,
  downsampleDpi: number,
  pageWidthPoints: number,
): { width: number; height: number } {
  const pageWidthInches = pageWidthPoints / 72;
  const currentDpi = imageWidth / pageWidthInches;
  if (currentDpi <= downsampleDpi) {
    return { width: imageWidth, height: imageHeight };
  }
  const scale = downsampleDpi / currentDpi;
  return {
    width: Math.max(1, Math.round(imageWidth * scale)),
    height: Math.max(1, Math.round(imageHeight * scale)),
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

class DomImageCodec implements ImageCodec {
  async reencode(
    jpegBytes: Uint8Array,
    targetWidth: number,
    targetHeight: number,
    quality: number,
  ): Promise<Uint8Array | null> {
    try {
      if (
        typeof createImageBitmap === "undefined" ||
        typeof document === "undefined"
      ) {
        throw new Error(
          "Image re-encoding needs a browser (createImageBitmap / canvas).",
        );
      }
      const blob = new Blob([jpegBytes as BlobPart], { type: "image/jpeg" });
      const bitmap = await createImageBitmap(blob);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
        const out = await canvasToBlob(canvas, quality);
        if (!out) return null;
        return new Uint8Array(await out.arrayBuffer());
      } finally {
        bitmap.close();
      }
    } catch {
      // A corrupt or exotic JPEG must not fail the whole job; the caller
      // keeps the original image and counts it as skipped.
      return null;
    }
  }
}

/** The browser codec. Call it only in a browser context (worker / UI). */
export function createImageCodec(): ImageCodec {
  return new DomImageCodec();
}
