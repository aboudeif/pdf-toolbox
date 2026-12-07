import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Plus, Trash2 } from "lucide-react";
import { Tabs } from "@base-ui/react/tabs";
import DropZone from "../../shared/ui/DropZone";
import ProgressBar from "../../shared/ui/ProgressBar";
import FileList from "../files/FileList";
import RangeInput from "../files/RangeInput";
import { useFiles, pageKey } from "../files/store";
import type { SplitJob } from "../files/engine";
import ThumbnailGrid from "../preview/ThumbnailGrid";
import MainPreview from "../preview/MainPreview";

type SplitMode = SplitJob["mode"];

const MODES: SplitMode[] = [
  "ranges",
  "extract",
  "perPage",
  "everyN",
  "atPages",
];

function baseName(name: string): string {
  return name.replace(/\.pdf$/i, "");
}

export default function SplitTool() {
  const { t } = useTranslation();
  const {
    state,
    addFiles,
    runSplit,
    downloadResult,
    cancelJob,
    setSplitFile,
    setPreview,
    parseRange,
  } = useFiles();
  const [mode, setMode] = useState<SplitMode>("ranges");
  const [ranges, setRanges] = useState<string[]>([""]);
  const [everyN, setEveryN] = useState("2");
  const [atPages, setAtPages] = useState("");
  const [atPagesError, setAtPagesError] = useState(false);

  const file =
    state.files.find((f) => f.id === state.splitFileId) ??
    state.files[0] ??
    null;

  const rangesValid = useMemo(() => {
    if (!file || !parseRange) {
      return true;
    }
    return ranges.every((range) => {
      if (range.trim() === "") {
        return false;
      }
      return parseRange(range, file.pageCount).ok;
    });
  }, [ranges, file, parseRange]);

  const selectedPages = useMemo(() => {
    if (!file) {
      return [];
    }
    // Deleted pages (grid edits) cannot be extracted.
    return [...state.selection]
      .filter((key) => key.startsWith(`${file.id}:`))
      .map((key) => Number(key.split(":")[1]))
      .filter((page) => !state.pageEdits.get(pageKey(file.id, page))?.deleted)
      .sort((a, b) => a - b);
  }, [state.selection, state.pageEdits, file]);

  /** At least one page is not deleted in the grid (FR-D5). */
  const hasLivePages = useMemo(() => {
    if (!file) {
      return false;
    }
    return Array.from({ length: file.pageCount }, (_, i) => i).some(
      (page) => !state.pageEdits.get(pageKey(file.id, page))?.deleted,
    );
  }, [state.pageEdits, file]);

  const everyNValue = Number.parseInt(everyN, 10);
  const everyNValid = Number.isInteger(everyNValue) && everyNValue >= 1;

  const atPagesValid = useMemo(() => {
    if (!file || atPages.trim() === "") {
      return false;
    }
    const parts = atPages.split(",").map((part) => part.trim());
    if (parts.some((part) => part === "" || !/^\d+$/.test(part))) {
      return false;
    }
    const numbers = parts.map(Number);
    return numbers.every((n) => n >= 1 && n <= file.pageCount);
  }, [atPages, file]);

  const canSplit = (() => {
    if (!file || state.jobStatus === "running" || !hasLivePages) {
      return false;
    }
    switch (mode) {
      case "ranges":
        return rangesValid;
      case "extract":
        return selectedPages.length > 0;
      case "perPage":
        return true;
      case "everyN":
        return everyNValid;
      case "atPages":
        return atPagesValid;
      default:
        return false;
    }
  })();

  const run = () => {
    if (!file || !canSplit) {
      return;
    }
    const base = baseName(file.name);
    if (mode === "ranges") {
      const job: SplitJob = { fileId: file.id, mode: "ranges", ranges };
      void runSplit(job, `${base}-split.zip`);
    } else if (mode === "extract") {
      const job: SplitJob = {
        fileId: file.id,
        mode: "extract",
        pages: selectedPages,
      };
      void runSplit(job, `${base}-extract.zip`);
    } else if (mode === "perPage") {
      const job: SplitJob = { fileId: file.id, mode: "perPage" };
      void runSplit(job, `${base}-split.zip`);
    } else if (mode === "everyN") {
      const job: SplitJob = { fileId: file.id, mode: "everyN", n: everyNValue };
      void runSplit(job, `${base}-split.zip`);
    } else {
      const at = atPages
        .split(",")
        .map((part) => Number(part.trim()))
        .sort((a, b) => a - b);
      const job: SplitJob = { fileId: file.id, mode: "atPages", at };
      void runSplit(job, `${base}-split.zip`);
    }
  };

  const previewFile = state.preview
    ? state.files.find((f) => f.id === state.preview?.fileId)
    : undefined;

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {t("split.description")}
      </p>
      <DropZone
        onFiles={(files) => void addFiles(files)}
        disabled={state.jobStatus === "running"}
      />
      {state.files.length > 1 && (
        <div className="flex flex-col gap-1">
          <label
            htmlFor="split-file"
            className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
          >
            {t("split.fileLabel")}
          </label>
          <select
            id="split-file"
            value={file?.id ?? ""}
            onChange={(event) => setSplitFile(event.target.value)}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
          >
            {state.files.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {state.files.length === 1 && <FileList />}
      {file && (
        <Tabs.Root
          value={mode}
          onValueChange={(value) => {
            if ((MODES as string[]).includes(value)) {
              setMode(value as SplitMode);
            }
          }}
        >
          <Tabs.List
            aria-label={t("split.modeLabel")}
            className="flex flex-wrap gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800"
          >
            {MODES.map((m) => (
              <Tabs.Tab
                key={m}
                value={m}
                className="rounded-md px-3 py-2 text-sm text-zinc-700 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 data-[active]:bg-white data-[active]:font-medium data-[active]:text-zinc-900 data-[active]:shadow dark:text-zinc-300 dark:hover:bg-zinc-900 dark:data-[active]:bg-zinc-900 dark:data-[active]:text-zinc-100"
              >
                {t(
                  `split.mode${m[0]?.toUpperCase()}${m.slice(1)}` as `split.mode${string}`,
                )}
              </Tabs.Tab>
            ))}
          </Tabs.List>

          <Tabs.Panel value="ranges" className="mt-4 flex flex-col gap-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t("split.rangesHint")}
            </p>
            {ranges.map((range, index) => (
              <div key={index} className="flex items-end gap-2">
                <div className="flex-1">
                  <RangeInput
                    fileId={file.id}
                    pageCount={file.pageCount}
                    value={range}
                    label={t("split.rangeLabel", { number: index + 1 })}
                    onChange={(next) =>
                      setRanges((prev) =>
                        prev.map((r, i) => (i === index ? next : r)),
                      )
                    }
                  />
                </div>
                {ranges.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setRanges((prev) => prev.filter((_, i) => i !== index))
                    }
                    aria-label={t("split.removeRange")}
                    className="rounded-lg p-2 text-red-600 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-400 dark:hover:bg-red-950"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => setRanges((prev) => [...prev, ""])}
              className="inline-flex w-fit items-center gap-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("split.addRange")}
            </button>
          </Tabs.Panel>

          <Tabs.Panel value="extract" className="mt-4 flex flex-col gap-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t("split.extractHint")}
            </p>
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              {selectedPages.length > 0
                ? t("common.pagesCount", { count: selectedPages.length })
                : t("errors.noSelection")}
            </p>
          </Tabs.Panel>

          <Tabs.Panel value="perPage" className="mt-4">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t("split.perPageHint")}
            </p>
          </Tabs.Panel>

          <Tabs.Panel value="everyN" className="mt-4 flex flex-col gap-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t("split.everyNHint")}
            </p>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="split-every-n"
                className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
              >
                {t("split.everyNLabel")}
              </label>
              <input
                id="split-every-n"
                type="number"
                min={1}
                max={file.pageCount}
                value={everyN}
                aria-invalid={everyNValid ? undefined : true}
                aria-describedby={
                  everyNValid ? undefined : "split-every-n-error"
                }
                onChange={(event) => setEveryN(event.target.value)}
                className="w-32 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              />
              {!everyNValid && (
                <p
                  id="split-every-n-error"
                  role="alert"
                  className="text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {t("errors.invalidN")}
                </p>
              )}
            </div>
          </Tabs.Panel>

          <Tabs.Panel value="atPages" className="mt-4 flex flex-col gap-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t("split.atPagesHint")}
            </p>
            <div className="flex flex-col gap-1">
              <label
                htmlFor="split-at-pages"
                className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
              >
                {t("split.atPagesLabel")}
              </label>
              <input
                id="split-at-pages"
                type="text"
                dir="ltr"
                value={atPages}
                placeholder={t("split.atPagesPlaceholder")}
                aria-invalid={
                  atPagesError || (atPages !== "" && !atPagesValid)
                    ? true
                    : undefined
                }
                onChange={(event) => {
                  setAtPages(event.target.value);
                  setAtPagesError(false);
                }}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              />
              {atPages !== "" && !atPagesValid && (
                <p
                  role="alert"
                  className="text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {t("errors.invalidAtPages")}
                </p>
              )}
            </div>
          </Tabs.Panel>
        </Tabs.Root>
      )}
      {file && (
        <section aria-label={file.name} className="flex flex-col gap-2">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {file.name}
          </h2>
          {/* Editable: rotate/delete/duplicate/reorder here apply to the
              split output too (FR-D5); the store attaches the grid edits
              to the SplitJob. */}
          <ThumbnailGrid file={file} />
        </section>
      )}
      {previewFile && state.preview && (
        <MainPreview
          file={previewFile}
          pageIndex={state.preview.pageIndex}
          onPageChange={(pageIndex) =>
            setPreview({ fileId: previewFile.id, pageIndex })
          }
          onClose={() => setPreview(null)}
        />
      )}
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
        {state.jobStatus === "running" ? (
          <ProgressBar progress={state.progress} onCancel={cancelJob} />
        ) : (
          <button
            type="button"
            disabled={!canSplit}
            onClick={run}
            className="self-start rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("split.splitButton")}
          </button>
        )}
        {!canSplit && state.files.length === 0 && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {t("split.emptyHint")}
          </p>
        )}
        {state.jobStatus === "error" && state.jobErrorKey && (
          <p
            role="alert"
            className="text-sm font-medium text-red-600 dark:text-red-400"
          >
            {t(state.jobErrorKey)}
          </p>
        )}
        {state.jobStatus === "done" &&
          state.result &&
          state.resultKind === "split" && (
            <div className="flex flex-col gap-2 rounded-lg bg-green-50 p-3 dark:bg-green-950">
              <p className="text-sm font-medium text-green-800 dark:text-green-200">
                {t("split.resultTitle")}
              </p>
              <p className="text-sm text-green-700 dark:text-green-300">
                {t("split.resultHint", { count: state.result.outputs.length })}
              </p>
              <button
                type="button"
                onClick={() => void downloadResult()}
                className="inline-flex w-fit items-center gap-2 rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {state.result.outputs.length > 1
                  ? t("split.downloadZip")
                  : t("common.download")}
              </button>
            </div>
          )}
      </div>
    </div>
  );
}
