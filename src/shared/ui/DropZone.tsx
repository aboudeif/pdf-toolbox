import { useRef, useState, type DragEvent } from "react";
import { useTranslation } from "react-i18next";
import { Upload } from "lucide-react";
import { isTauri } from "../../lib/tauri/platform";

interface DropZoneProps {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}

export default function DropZone({ onFiles, disabled }: DropZoneProps) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) {
      return;
    }
    // Under Tauri the native drag-drop listener (src/lib/tauri/dragdrop)
    // owns file drops — on Linux WebKitGTK the DOM drop yields only a
    // file URI, not contents. Ignoring the DOM drop here prevents a
    // file from being added twice (once by each path) on Windows/macOS.
    if (isTauri()) {
      return;
    }
    const files = Array.from(event.dataTransfer.files);
    // Every dropped file is passed through so the store can reject
    // non-PDFs with a friendly per-file error (FR-E1).
    if (files.length > 0) {
      onFiles(files);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) {
      setDragging(true);
    }
  };

  return (
    <div
      data-testid="drop-zone"
      onDragLeave={() => setDragging(false)}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
        dragging
          ? "border-blue-600 bg-blue-50 dark:border-blue-400 dark:bg-blue-950"
          : "border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900"
      }`}
    >
      <Upload
        className="h-8 w-8 text-zinc-500 dark:text-zinc-400"
        aria-hidden="true"
      />
      <p className="text-base font-medium text-zinc-900 dark:text-zinc-100">
        {dragging ? t("dropzone.dragging") : t("dropzone.title")}
      </p>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {t("dropzone.hint")} · {t("dropzone.accept")}
      </p>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className="mt-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {t("common.browse")}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="application/pdf,.pdf"
        className="sr-only"
        aria-label={t("dropzone.title")}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length > 0) {
            onFiles(files);
          }
          event.target.value = "";
        }}
      />
    </div>
  );
}
