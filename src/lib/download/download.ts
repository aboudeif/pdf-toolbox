/**
 * Downloads (FR-E6): Blob-URL delivery with delayed revocation and the
 * iOS Safari fallback, plus filename sanitisation.
 *
 * The object URL is revoked after 60 seconds, not immediately after the
 * synthetic click — Safari/Firefox may resolve the URL after it is gone,
 * which would otherwise produce an aborted or zero-byte download.
 *
 * Desktop (Tauri) branch (doc 08 §4.1, §9): Tauri webviews have no
 * browser download manager — a Blob-URL anchor click silently saves
 * nothing on macOS and lands inconsistently elsewhere. Under Tauri the
 * save goes through the native dialog + fs plugins instead, while the
 * web path below is kept byte-for-byte identical.
 */

import { isTauri } from "../tauri/platform";

/**
 * How long a Blob object URL stays alive after the download click
 * (60 seconds, in milliseconds): Safari/Firefox may resolve the URL
 * after it is gone, which would otherwise produce an aborted or
 * zero-byte download.
 */
export const OBJECT_URL_REVOKE_DELAY_MS = 60_000;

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
 * Save bytes as a file.
 *
 * - Under Tauri: opens the native save dialog (pre-filled with the
 *   filename, PDF/ZIP filter) and writes the bytes with the fs plugin.
 *   If the user cancels the dialog, this returns silently — no error,
 *   no file. If the write fails, it throws an Error with a clear
 *   message; callers surface it (downloadResult's promise rejects).
 * - On the web: the original Blob-URL + anchor path, with the iOS
 *   Safari fallback. Unchanged behaviour.
 */
export async function downloadBlob(
  bytes: Uint8Array,
  filename: string,
  mime = "application/pdf",
): Promise<void> {
  if (isTauri()) {
    await downloadBlobTauri(bytes, filename, mime);
    return;
  }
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
  window.setTimeout(
    () => URL.revokeObjectURL(url),
    OBJECT_URL_REVOKE_DELAY_MS,
  );
}

async function downloadBlobTauri(
  bytes: Uint8Array,
  filename: string,
  mime: string,
): Promise<void> {
  // Dynamic imports: the Tauri plugins are only loaded inside the
  // desktop shell, never in the web build's first paint.
  const { save } = await import("@tauri-apps/plugin-dialog");
  const { writeFile } = await import("@tauri-apps/plugin-fs");
  const isZip = mime === "application/zip";
  const path = await save({
    defaultPath: filename,
    filters: [
      isZip
        ? { extensions: ["zip"], name: "ZIP archive" }
        : { extensions: ["pdf"], name: "PDF document" },
    ],
  });
  // Dialog cancelled: not an error, just no file.
  if (path === null) {
    return;
  }
  try {
    await writeFile(path, bytes);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not save "${filename}": ${detail}`);
  }
}
