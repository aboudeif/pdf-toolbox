import { useTranslation } from "react-i18next";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FileText,
  ShieldAlert,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { formatBytes } from "../../shared/format";
import { isLargeFile } from "./validate";
import { useFiles } from "./store";
import RangeInput from "./RangeInput";

interface FileListProps {
  /** Show per-file range inputs (merge). Split/compress use a single file. */
  showRanges?: boolean;
  /** Only these files are listed; defaults to all files. */
  fileIds?: string[];
}

export default function FileList({
  showRanges = false,
  fileIds,
}: FileListProps) {
  const { t } = useTranslation();
  const { state, removeFile, moveFile, sortFilesAZ, setRange } = useFiles();
  const files = fileIds
    ? state.files.filter((f) => fileIds.includes(f.id))
    : state.files;
  const names = new Map<string, number>();
  for (const file of state.files) {
    names.set(file.name, (names.get(file.name) ?? 0) + 1);
  }

  if (files.length === 0) {
    return (
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {t("files.emptyList")}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          {t("files.listTitle")}
        </h2>
        {files.length > 1 && (
          <button
            type="button"
            onClick={sortFilesAZ}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
            {t("files.sortAZ")}
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-3">
        {files.map((file, index) => {
          const warning = state.warnings[file.id];
          const isDuplicate = (names.get(file.name) ?? 0) > 1;
          return (
            <li
              key={file.id}
              className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <div className="flex items-start gap-3">
                <FileText
                  className="mt-0.5 h-5 w-5 shrink-0 text-zinc-500 dark:text-zinc-400"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {file.name}
                  </p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    {t("common.pagesCount", { count: file.pageCount })} ·{" "}
                    {t("common.fileSize", { size: formatBytes(file.size) })}
                  </p>
                  {file.encrypted && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("files.encryptedBadge")}
                    </p>
                  )}
                  {isDuplicate && (
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      {t("files.duplicateName")}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveFile(index, index - 1)}
                    aria-label={t("files.moveUp", { name: file.name })}
                    className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={index === files.length - 1}
                    onClick={() => moveFile(index, index + 1)}
                    aria-label={t("files.moveDown", { name: file.name })}
                    className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFile(file.id)}
                    aria-label={t("files.removeFile", { name: file.name })}
                    className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-400 dark:hover:bg-red-950"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              {isLargeFile(file.size) && (
                <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                  <TriangleAlert
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  {t("files.largeFileWarning")}
                </p>
              )}
              {warning?.hasForm && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  {t("files.formWarning")}
                </p>
              )}
              {warning?.hasOutline && !warning?.hasForm && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  {t("files.outlineWarning")}
                </p>
              )}
              {showRanges && (
                <RangeInput
                  fileId={file.id}
                  pageCount={file.pageCount}
                  value={state.ranges[file.id] ?? ""}
                  onChange={(range) => setRange(file.id, range)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
