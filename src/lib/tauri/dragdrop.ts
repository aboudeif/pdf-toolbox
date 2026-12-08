/**
 * Tauri file-intake bridge (doc 08 §4.1, §9): HTML5 drag-drop works on
 * Windows/macOS, but on Linux WebKitGTK a drop into the webview yields
 * only the dropped file's URI, not its contents. The native drag-drop
 * event is the reliable path on all three desktop OSes, so it owns file
 * drops under Tauri — registered only when `isTauri()` is true, never
 * in the web build.
 *
 * Dropped files are read with the fs plugin and handed to the store's
 * `addFiles` as real `File` objects, so they go through exactly the
 * same validation and caps as picker-added files (magic bytes, 50 MB
 * per file / 100 MB total). A path that cannot be read at all (e.g. a
 * dropped folder) is skipped so it does not drop the other files;
 * non-PDFs still reach `addFiles` and get its friendly per-file error.
 *
 * Double-add guard: DropZone ignores DOM drops while under Tauri (see
 * DropZone.tsx), so a physical drop is handled once, by this listener.
 */
import { isTauri } from "./platform";

export type TauriDropFilesFn = (files: File[]) => Promise<void> | void;

function fileNameFromPath(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] ?? path;
}

export async function listenForTauriFileDrops(
  onFiles: TauriDropFilesFn,
): Promise<() => void> {
  if (!isTauri()) {
    return () => {};
  }
  // Dynamic imports: the Tauri APIs are only loaded inside the desktop
  // shell, never in the web build.
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  const { readFile } = await import("@tauri-apps/plugin-fs");
  const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
    // Narrow into a const first: narrowing on `event.payload` itself is
    // lost inside the async closure below.
    const payload = event.payload;
    if (payload.type !== "drop") {
      return;
    }
    const paths = payload.paths;
    void (async () => {
      const files: File[] = [];
      for (const path of paths) {
        try {
          const bytes = await readFile(path);
          files.push(
            new File([bytes], fileNameFromPath(path), {
              type: "application/pdf",
            }),
          );
        } catch {
          // Unreadable path (e.g. a dropped folder): skip it, keep the rest.
          continue;
        }
      }
      if (files.length > 0) {
        await onFiles(files);
      }
    })();
  });
  return unlisten;
}
