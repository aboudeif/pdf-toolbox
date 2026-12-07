import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import type { SourceFile } from "../files/engine";
import { usePreviewDocument } from "./usePreviewDocument";

interface MainPreviewProps {
  file: SourceFile;
  pageIndex: number;
  onPageChange: (pageIndex: number) => void;
  onClose?: () => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

export default function MainPreview({
  file,
  pageIndex,
  onPageChange,
  onClose,
}: MainPreviewProps) {
  const { t } = useTranslation();
  const doc = usePreviewDocument(file);
  const [zoom, setZoom] = useState(1);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const layer = textLayerRef.current;
    if (!doc || !canvas || !layer) {
      return;
    }
    let cancelled = false;
    const dpr = window.devicePixelRatio || 1;
    void doc
      .renderPage(pageIndex, canvas, zoom * dpr)
      .then(async ({ width, height }) => {
        if (cancelled) {
          return;
        }
        canvas.style.width = `${width / dpr}px`;
        canvas.style.height = `${height / dpr}px`;
        layer.innerHTML = "";
        layer.style.width = `${width / dpr}px`;
        layer.style.height = `${height / dpr}px`;
        await doc.renderTextLayer(pageIndex, layer, zoom);
      })
      .catch(() => {
        // Render failures leave the previous frame in place.
      });
    return () => {
      cancelled = true;
    };
  }, [doc, pageIndex, zoom]);

  const canPrev = pageIndex > 0;
  const canNext = pageIndex < file.pageCount - 1;

  return (
    <section
      aria-label={t("preview.previewTitle")}
      className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
          {file.name} —{" "}
          {t("common.pageOf", {
            current: pageIndex + 1,
            total: file.pageCount,
          })}
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - ZOOM_STEP))}
            disabled={zoom <= MIN_ZOOM}
            aria-label={t("preview.zoomOut")}
            className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label={t("preview.zoomReset")}
            className="min-w-14 rounded-lg px-2 py-1 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + ZOOM_STEP))}
            disabled={zoom >= MAX_ZOOM}
            aria-label={t("preview.zoomIn")}
            className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close")}
              className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <div className="flex justify-center overflow-auto rounded-lg bg-zinc-100 p-2 dark:bg-zinc-800">
        <div className="relative shrink-0">
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="block bg-white shadow"
          />
          {/* The text layer sits over the canvas so the page text stays selectable. */}
          <div
            ref={textLayerRef}
            className="textLayer"
            aria-label={t("preview.selectPage", { number: pageIndex + 1 })}
          />
        </div>
      </div>
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => onPageChange(pageIndex - 1)}
          disabled={!canPrev}
          aria-label={t("preview.previousPage")}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-30 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t("preview.previousPage")}
        </button>
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          {t("common.pageOf", {
            current: pageIndex + 1,
            total: file.pageCount,
          })}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(pageIndex + 1)}
          disabled={!canNext}
          aria-label={t("preview.nextPage")}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-30 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          {t("preview.nextPage")}
          <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
