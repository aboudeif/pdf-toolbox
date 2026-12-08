import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  RotateCw,
  Trash2,
  Undo2,
} from "lucide-react";
import type { PreviewDocument } from "../../lib/preview";
import type { SourceFile } from "../files/engine";
import { pageKey, useFiles } from "../files/store";
import { usePreviewDocument } from "./usePreviewDocument";

/** How far outside the viewport thumbnails start rendering (px). */
const THUMBNAIL_PRELOAD_MARGIN_PX = 200;

interface ThumbnailGridProps {
  file: SourceFile;
  /** When false, hide rotate/duplicate/delete/reorder controls (selection only). */
  editable?: boolean;
}

/** Drag state lives outside React: the drop target reads what was dragged. */
const dragState: { current: { fileId: string; pages: number[] } | null } = {
  current: null,
};

function ThumbnailItem({
  doc,
  file,
  pageIndex,
  position,
  selected,
  deleted,
  rotate,
  editable,
  onDropOn,
}: {
  doc: PreviewDocument | null;
  file: SourceFile;
  pageIndex: number;
  position: number;
  selected: boolean;
  deleted: boolean;
  rotate: number;
  editable: boolean;
  onDropOn: (targetPosition: number) => void;
}) {
  const { t } = useTranslation();
  const {
    state,
    togglePageSelection,
    rotatePage,
    deletePage,
    restorePage,
    duplicatePage,
    movePage,
    setPreview,
  } = useFiles();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  // Without IntersectionObserver (jsdom / old browsers) everything is visible.
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
        }
      },
      { rootMargin: `${THUMBNAIL_PRELOAD_MARGIN_PX}px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !doc || rendered) {
      return;
    }
    let cancelled = false;
    // No scale argument: renderThumbnail defaults to THUMBNAIL_SCALE
    // (the single source for the thumbnail scale, in src/lib/preview).
    void doc
      .renderThumbnail(pageIndex)
      .then((thumb) => {
        if (cancelled) {
          return;
        }
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (canvas && context) {
          canvas.width = thumb.width;
          canvas.height = thumb.height;
          context.drawImage(thumb, 0, 0);
        }
        setRendered(true);
      })
      .catch(() => {
        // A single failed thumbnail never breaks the grid.
      });
    return () => {
      cancelled = true;
    };
  }, [visible, doc, pageIndex, rendered]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      movePage(file.id, pageIndex, event.key === "ArrowLeft" ? -1 : 1);
    }
  };

  const handleDragStart = (event: DragEvent<HTMLButtonElement>) => {
    const selectedPages = [...state.selection]
      .filter((key) => key.startsWith(`${file.id}:`))
      .map((key) => Number(key.split(":")[1]));
    const pages = selectedPages.includes(pageIndex)
      ? selectedPages
      : [pageIndex];
    dragState.current = { fileId: file.id, pages };
    event.dataTransfer.setData(
      "text/plain",
      JSON.stringify({ fileId: file.id, pageIndex }),
    );
    event.dataTransfer.effectAllowed = "move";
  };

  return (
    <div
      ref={wrapperRef}
      className={`group relative flex flex-col items-center gap-1 rounded-lg border p-1.5 ${
        selected
          ? "border-blue-600 bg-blue-50 dark:border-blue-400 dark:bg-blue-950"
          : "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
      } ${deleted ? "opacity-50" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDropOn(position);
      }}
    >
      <button
        type="button"
        draggable={editable}
        onDragStart={handleDragStart}
        onClick={(event) =>
          togglePageSelection(file.id, pageIndex, {
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
            shiftKey: event.shiftKey,
          })
        }
        onDoubleClick={() => setPreview({ fileId: file.id, pageIndex })}
        onKeyDown={handleKeyDown}
        aria-label={t("preview.selectPage", { number: pageIndex + 1 })}
        aria-pressed={selected}
        className="relative block w-full cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        <span className="block min-h-24 w-full overflow-hidden rounded-md bg-zinc-100 dark:bg-zinc-800">
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="mx-auto block max-h-32 w-auto max-w-full"
            style={{ transform: rotate ? `rotate(${rotate}deg)` : undefined }}
          />
          {!rendered && (
            <span
              className="flex h-24 items-center justify-center"
              aria-hidden="true"
            >
              <span className="h-16 w-12 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700 motion-reduce:animate-none" />
            </span>
          )}
        </span>
        <span className="mt-1 block text-center text-xs text-zinc-600 dark:text-zinc-400">
          {t("preview.selectPage", { number: pageIndex + 1 })}
        </span>
      </button>
      {deleted && (
        <span className="absolute start-1 top-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
          {t("preview.pageDeleted")}
        </span>
      )}
      {editable && (
        <span className="absolute end-1 top-1 flex gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100">
          <button
            type="button"
            onClick={() => rotatePage(file.id, pageIndex)}
            aria-label={t("preview.rotatePage", { number: pageIndex + 1 })}
            title={t("preview.rotatePage", { number: pageIndex + 1 })}
            className="rounded-md bg-white/90 p-1 text-zinc-700 shadow hover:bg-white focus-visible:outline-2 focus-visible:outline-blue-600 dark:bg-zinc-800/90 dark:text-zinc-200"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => duplicatePage(file.id, pageIndex)}
            aria-label={t("preview.duplicatePage", { number: pageIndex + 1 })}
            title={t("preview.duplicatePage", { number: pageIndex + 1 })}
            className="rounded-md bg-white/90 p-1 text-zinc-700 shadow hover:bg-white focus-visible:outline-2 focus-visible:outline-blue-600 dark:bg-zinc-800/90 dark:text-zinc-200"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {deleted ? (
            <button
              type="button"
              onClick={() => restorePage(file.id, pageIndex)}
              aria-label={t("preview.restorePage", { number: pageIndex + 1 })}
              title={t("preview.restorePage", { number: pageIndex + 1 })}
              className="rounded-md bg-white/90 p-1 text-zinc-700 shadow hover:bg-white focus-visible:outline-2 focus-visible:outline-blue-600 dark:bg-zinc-800/90 dark:text-zinc-200"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => deletePage(file.id, pageIndex)}
              aria-label={t("preview.deletePage", { number: pageIndex + 1 })}
              title={t("preview.deletePage", { number: pageIndex + 1 })}
              className="rounded-md bg-white/90 p-1 text-red-600 shadow hover:bg-white focus-visible:outline-2 focus-visible:outline-red-600 dark:bg-zinc-800/90 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </span>
      )}
      {editable && (
        <span className="flex gap-0.5">
          <button
            type="button"
            onClick={() => movePage(file.id, pageIndex, -1)}
            aria-label={t("preview.movePageLeft", { number: pageIndex + 1 })}
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <ChevronLeft
              className="h-3.5 w-3.5 rtl:rotate-180"
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={() => movePage(file.id, pageIndex, 1)}
            aria-label={t("preview.movePageRight", { number: pageIndex + 1 })}
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <ChevronRight
              className="h-3.5 w-3.5 rtl:rotate-180"
              aria-hidden="true"
            />
          </button>
        </span>
      )}
    </div>
  );
}

export default function ThumbnailGrid({
  file,
  editable = true,
}: ThumbnailGridProps) {
  const { state, reorderPages } = useFiles();
  const doc = usePreviewDocument(file);
  const order = state.pageOrder.get(file.id) ?? [];

  const handleDropOn = (targetPosition: number) => {
    const dragged = dragState.current;
    if (!dragged || dragged.fileId !== file.id) {
      return;
    }
    reorderPages(file.id, dragged.pages, targetPosition);
    dragState.current = null;
  };

  return (
    <div
      role="group"
      aria-label={file.name}
      className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6"
    >
      {order.map((pageIndex, position) => {
        const key = pageKey(file.id, pageIndex);
        const edit = state.pageEdits.get(key);
        return (
          <ThumbnailItem
            key={`${pageIndex}-${position}`}
            doc={doc}
            file={file}
            pageIndex={pageIndex}
            position={position}
            selected={state.selection.has(key)}
            deleted={edit?.deleted ?? false}
            rotate={edit?.rotate ?? 0}
            editable={editable}
            onDropOn={handleDropOn}
          />
        );
      })}
    </div>
  );
}
