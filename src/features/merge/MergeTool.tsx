import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download } from "lucide-react";
import DropZone from "../../shared/ui/DropZone";
import ProgressBar from "../../shared/ui/ProgressBar";
import FileList from "../files/FileList";
import { useFiles } from "../files/store";
import { mergedOutputName } from "../../shared/naming";
import ThumbnailGrid from "../preview/ThumbnailGrid";
import MainPreview from "../preview/MainPreview";

export default function MergeTool() {
  const { t } = useTranslation();
  const {
    state,
    addFiles,
    runMerge,
    downloadResult,
    cancelJob,
    setPreview,
    parseRange,
  } = useFiles();
  const [outputName, setOutputName] = useState("");

  const firstFile = state.files[0];
  const defaultName = firstFile
    ? mergedOutputName(firstFile.name)
    : "merged.pdf";
  const effectiveName = outputName.trim() === "" ? defaultName : outputName;

  const rangesValid = useMemo(() => {
    if (!parseRange) {
      return true;
    }
    return state.files.every((file) => {
      const range = state.ranges[file.id] ?? "";
      if (range.trim() === "") {
        return true;
      }
      return parseRange(range, file.pageCount).ok;
    });
  }, [state.files, state.ranges, parseRange]);

  const hasPages = state.files.some((file) => {
    const order = state.pageOrder.get(file.id) ?? [];
    return order.some((pageIndex) => {
      const edit = state.pageEdits.get(`${file.id}:${pageIndex}`);
      return !edit?.deleted;
    });
  });

  const canMerge =
    state.files.length > 0 &&
    hasPages &&
    rangesValid &&
    state.jobStatus !== "running";
  const previewFile = state.preview
    ? state.files.find((f) => f.id === state.preview?.fileId)
    : undefined;

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {t("merge.description")}
      </p>
      <DropZone
        onFiles={(files) => void addFiles(files)}
        disabled={state.jobStatus === "running"}
      />
      <FileList showRanges />
      {state.files.length > 0 && (
        <section
          aria-label={t("merge.pagesTitle")}
          className="flex flex-col gap-4"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t("merge.pagesTitle")}
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {t("merge.pagesHint")}
          </p>
          {state.files.map((file) => (
            <div key={file.id} className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                {file.name}
              </h3>
              <ThumbnailGrid file={file} />
            </div>
          ))}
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
        <label
          htmlFor="merge-output-name"
          className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
        >
          {t("merge.outputNameLabel")}
        </label>
        <input
          id="merge-output-name"
          type="text"
          value={outputName}
          placeholder={defaultName}
          onChange={(event) => setOutputName(event.target.value)}
          aria-describedby="merge-output-name-hint"
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
        />
        <p
          id="merge-output-name-hint"
          className="text-xs text-zinc-500 dark:text-zinc-400"
        >
          {t("merge.outputNameHint")}
        </p>
        {state.jobStatus === "running" ? (
          <ProgressBar progress={state.progress} onCancel={cancelJob} />
        ) : (
          <button
            type="button"
            disabled={!canMerge}
            onClick={() => void runMerge(effectiveName)}
            className="self-start rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("merge.mergeButton")}
          </button>
        )}
        {!canMerge && state.files.length === 0 && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {t("merge.emptyHint")}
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
          state.resultKind === "merge" && (
            <div className="flex flex-col gap-2 rounded-lg bg-green-50 p-3 dark:bg-green-950">
              <p className="text-sm font-medium text-green-800 dark:text-green-200">
                {t("merge.resultTitle")}
              </p>
              <p className="text-sm text-green-700 dark:text-green-300">
                {t("merge.resultHint")}
              </p>
              <button
                type="button"
                onClick={() => void downloadResult()}
                className="inline-flex w-fit items-center gap-2 rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {t("common.download")} — {effectiveName}
              </button>
            </div>
          )}
      </div>
    </div>
  );
}
