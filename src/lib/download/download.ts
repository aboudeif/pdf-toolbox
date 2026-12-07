/**
 * Downloads (FR-E6): Blob-URL delivery with delayed revocation and the
 * iOS Safari fallback, plus filename sanitisation.
 *
 * The object URL is revoked after 60 seconds, not immediately after the
 * synthetic click — Safari/Firefox may resolve the URL after it is gone,
 * which would otherwise produce an aborted or zero-byte download.
 */

export function sanitizeFilename(name: string, fallback: string): string {
  // Strip path separators and control characters; never trust the
  // caller-supplied name verbatim.
  const cleaned = name
    .replace(/[\\/]/g, "")
    // eslint-disable-next-line no-control-regex -- matching control chars is the point here.
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .replace(/^[.\s]+/, "");
  // After stripping, a bare extension (".pdf" → "pdf") means no real name.
  const lower = cleaned.toLowerCase();
  if (lower === "" || lower === "pdf" || lower === "zip") return fallback;
  // Split ZIP downloads keep their .zip suffix (FR-B3); everything else is
  // a PDF name and gets .pdf when the extension is missing.
  return lower.endsWith(".pdf") || lower.endsWith(".zip")
    ? cleaned
    : `${cleaned}.pdf`;
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const { userAgent, platform, maxTouchPoints } = navigator;
  if (/iPad|iPhone|iPod/.test(userAgent)) return true;
  // iPadOS 13+ reports itself as a Mac; touch points give it away.
  return platform === "MacIntel" && maxTouchPoints > 1;
}

/**
 * Download bytes as a file. On iOS Safari the `download` attribute on
 * `blob:` URLs is ignored, so the blob is opened in a new tab instead and
 * the user saves it via Share/Save; the object URL stays alive for 60 s
 * while they do so.
 */
export function downloadBlob(
  bytes: Uint8Array,
  filename: string,
  mime = "application/pdf",
): void {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  if (isIOS()) {
    window.open(url, "_blank");
  } else {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
