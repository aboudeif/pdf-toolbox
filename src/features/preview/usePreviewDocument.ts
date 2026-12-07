import { useEffect, useState } from "react";
import { loadPreviewDocument, type PreviewDocument } from "../../lib/preview";
import type { SourceFile } from "../files/engine";

/**
 * Loads a pdf.js preview document for a file and destroys it on unmount or
 * when the file changes. Each caller gets its own document (the bytes are
 * copied for pdf.js, so the store's copy stays intact).
 */
export function usePreviewDocument(
  file: SourceFile | null,
): PreviewDocument | null {
  const [doc, setDoc] = useState<PreviewDocument | null>(null);

  useEffect(() => {
    if (!file) {
      return;
    }
    let alive = true;
    let loaded: PreviewDocument | null = null;
    void loadPreviewDocument(file.bytes)
      .then((previewDoc) => {
        loaded = previewDoc;
        if (alive) {
          setDoc(previewDoc);
        } else {
          previewDoc.destroy();
        }
      })
      .catch(() => {
        // Loading failures surface through the file list errors; the grid
        // simply stays empty.
      });
    return () => {
      alive = false;
      if (loaded) {
        loaded.destroy();
      }
    };
  }, [file]);

  return doc;
}
